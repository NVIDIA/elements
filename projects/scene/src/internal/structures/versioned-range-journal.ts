// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { appendRange, areRangesNormalized, type RangeInterval } from './range-interval.js';
import { RangeSet } from './range-set.js';

export interface VersionedRangeSnapshot {
  readonly baseVersion: number;
  readonly version: number;
  readonly ranges: readonly Readonly<RangeInterval>[];
}

const EMPTY_RANGES = Object.freeze([]);
const COMPACT_AFTER_RANGES = 256;

/** Stores one covered version window and a conservative byte-range union. */
export class VersionedRangeJournal {
  #window?: { baseVersion: number; version: number; ranges: RangeSet; unmerged: number };
  #snapshot?: VersionedRangeSnapshot;

  /** Extends continuous history or starts a new window after a gap. Invalid records leave the journal unchanged. */
  record(change: VersionedRangeSnapshot): void {
    validateWindow(change);
    const current = this.#window;
    if (current && change.version < current.version)
      throw new RangeError('Range journal versions must not move backwards.');
    const window =
      current && change.baseVersion <= current.version
        ? current
        : { baseVersion: change.baseVersion, version: change.version, ranges: new RangeSet(), unmerged: 0 };
    window.ranges.addAll(change.ranges);
    window.baseVersion = Math.min(window.baseVersion, change.baseVersion);
    window.version = change.version;
    window.unmerged += change.ranges.length;
    if (window.unmerged >= COMPACT_AFTER_RANGES) {
      window.ranges.compact();
      window.unmerged = 0;
    }
    this.#window = window;
    this.#snapshot = undefined;
  }

  /** Returns a stable immutable snapshot until the next record or clear. */
  snapshot(): VersionedRangeSnapshot | undefined {
    const window = this.#window;
    if (window)
      return (this.#snapshot ??= freezeSnapshot(window.baseVersion, window.version, window.ranges.snapshot()));
    return undefined;
  }

  drain(): VersionedRangeSnapshot | undefined {
    const snapshot = this.snapshot();
    this.clear();
    return snapshot;
  }

  clear(): void {
    this.#window = undefined;
    this.#snapshot = undefined;
  }
}

/** Tests whether this window covers every generation after a consumer's version. */
export function hasVersionedRangeCoverage(
  baseVersion: number | undefined,
  version: number | undefined,
  consumerVersion: number | undefined
): boolean {
  return (
    baseVersion !== undefined &&
    version !== undefined &&
    consumerVersion !== undefined &&
    Number.isSafeInteger(baseVersion) &&
    Number.isSafeInteger(version) &&
    Number.isSafeInteger(consumerVersion) &&
    baseVersion >= 0 &&
    baseVersion <= consumerVersion &&
    consumerVersion <= version
  );
}

/** Combines cancelled and current work only when their version windows overlap or meet. */
export function mergeVersionedRangeSnapshots(
  previous: VersionedRangeSnapshot | undefined,
  current: VersionedRangeSnapshot | undefined,
  version: number
): VersionedRangeSnapshot | undefined {
  validateVersion(version);
  const latest = current ?? (previous?.version === version ? previous : undefined);
  if (!latest || latest.version !== version) return undefined;
  validateWindow(latest);
  const continuous =
    previous && current && hasVersionedRangeCoverage(current.baseVersion, current.version, previous.version);
  let previousRanges: readonly Readonly<RangeInterval>[] = [];
  if (continuous) {
    validateWindow(previous);
    previousRanges = previous.ranges;
  }
  const ranges = mergeRanges(previousRanges, latest.ranges);
  const baseVersion = continuous ? Math.min(previous.baseVersion, latest.baseVersion) : latest.baseVersion;
  return freezeSnapshot(baseVersion, version, ranges);
}

function mergeRanges(left: VersionedRangeSnapshot['ranges'], right: VersionedRangeSnapshot['ranges']): RangeInterval[] {
  if (!areRangesNormalized(left) || !areRangesNormalized(right)) {
    const ranges = new RangeSet();
    ranges.addAll(left);
    ranges.addAll(right);
    return ranges.drain();
  }
  const merged: RangeInterval[] = [];
  let index = 0;
  let next = left[index];
  for (const range of right) {
    for (; next && next.offset <= range.offset; next = left[++index]) appendRange(merged, next);
    appendRange(merged, range);
  }
  for (; next; next = left[++index]) appendRange(merged, next);
  return merged;
}

function freezeSnapshot(baseVersion: number, version: number, ranges: RangeInterval[]): VersionedRangeSnapshot {
  for (const range of ranges) Object.freeze(range);
  return Object.freeze({ baseVersion, version, ranges: ranges.length ? Object.freeze(ranges) : EMPTY_RANGES });
}

function validateWindow(window: VersionedRangeSnapshot): void {
  validateVersion(window.baseVersion);
  validateVersion(window.version);
  if (
    window.version < window.baseVersion ||
    (window.version === window.baseVersion && window.ranges.some(range => range.size > 0))
  ) {
    throw new RangeError('Changed ranges require a forward version window.');
  }
}

function validateVersion(version: number): void {
  if (!Number.isSafeInteger(version) || version < 0)
    throw new RangeError('Range journal versions must be nonnegative safe integers.');
}
