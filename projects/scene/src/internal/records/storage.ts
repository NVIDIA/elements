// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CopyOnWriteBytes } from '../structures/copy-on-write-bytes.js';
import { FlagPrefixIndex } from '../structures/flag-prefix-index.js';
import { RangeSet, type RangeInterval } from '../structures/range-set.js';
import { isRecordCount, type RecordPublicationRange } from './packed-record-source.js';
import type { PackedSourcePublication } from './packed-source-publication.js';

export const INVALID_RECORD = 1;
export const TRANSPARENT_RECORD = 2;
export const OPAQUE_RECORD = 4;
export type RecordIssue = 'layout-stride-mismatch' | 'layout-value-invalid';

/** Visible record counts and pending transfers at a layer snapshot boundary. */
export interface RecordRenderData {
  readonly bytes: Uint8Array | null;
  readonly count: number;
  readonly opaque: boolean;
  readonly ready: boolean;
  readonly transparent: boolean;
  readonly uploadRanges: readonly RangeInterval[];
}

export interface PreparedRecords {
  readonly bytes: Uint8Array;
  readonly summary: FlagPrefixIndex;
}

/** Owns the captured generation, its validation index, and pending upload ranges together. */
export abstract class RecordStorage {
  protected readonly storage = new CopyOnWriteBytes();
  protected readonly dirtyRanges = new RangeSet();
  protected summary: FlagPrefixIndex;
  protected shared = false;
  protected version = 0;
  protected strideMismatch = false;
  readonly #stride: number;
  readonly #label: string;
  #source: ArrayBufferView | null = null;
  #sourceCount?: number;

  protected constructor(stride: number, flags: number, label: string) {
    this.#stride = stride;
    this.summary = new FlagPrefixIndex(flags);
    this.#label = label;
  }

  abstract get ready(): boolean;
  protected abstract commitRange(source: ArrayBufferView, range: RecordPublicationRange): void;
  protected abstract validateRecords(): void;

  get source(): ArrayBufferView | null {
    return this.#source;
  }

  get capacity(): number {
    return (this.storage.bytes?.byteLength ?? 0) / this.#stride;
  }

  get effectiveCount(): number {
    return this.#sourceCount ?? this.capacity;
  }

  setSourceCount(value: number | undefined): void {
    if (value !== undefined && !isRecordCount(value, this.capacity)) {
      throw new RangeError(`The ${this.#label} source count must be a nonnegative integer within capacity.`);
    }
    if (this.#sourceCount === value) return;
    this.#sourceCount = value;
    this.version++;
  }

  protected replaceRecords(source: ArrayBufferView | null, count?: number, prepared?: PreparedRecords): void {
    this.#source = source;
    this.#sourceCount = undefined;
    this.version++;
    this.dirtyRanges.clear();
    this.strideMismatch = source !== null && source.byteLength % this.#stride !== 0;
    if (!source || this.strideMismatch) {
      this.detachIndexes();
      this.storage.clear();
      this.summary.reset(0);
      return;
    }
    if (prepared) this.#adopt(prepared);
    else this.#copy(source);
    this.setSourceCount(count);
    this.dirtyRanges.add(0, source.byteLength);
  }

  #adopt(prepared: PreparedRecords): void {
    this.storage.adopt(prepared.bytes);
    this.summary = prepared.summary;
    this.shared = true;
  }

  #copy(source: ArrayBufferView): void {
    this.detachIndexes();
    if (!this.storage.replace(getArrayBufferViewBytes(source))) this.summary.reset(this.capacity);
    this.validateRecords();
  }

  protected captureRecords(): PreparedRecords | null {
    const bytes = this.storage.captureSnapshot();
    if (!bytes) return null;
    this.shared = true;
    return { bytes, summary: this.summary };
  }

  protected detachIndexes(): void {
    if (!this.shared) return;
    this.summary = this.summary.clone();
    this.shared = false;
  }

  protected writable(): Uint8Array | null {
    this.detachIndexes();
    return this.storage.writable();
  }

  /** Check all active edits and retained gaps before allowing a consumer to write anything. */
  protected validatedRanges(
    source: Uint8Array,
    publication: PackedSourcePublication,
    rangeIsValid: (records: DataView, start: number, end: number) => boolean
  ): readonly RecordPublicationRange[] | null {
    const { activeCount } = publication.resolved;
    if (this.strideMismatch || source.byteLength !== this.capacity * this.#stride || activeCount > this.capacity)
      return null;
    const ranges = publication.geometryChanged ? publication.resolved.ranges : [];
    try {
      const records = new DataView(source.buffer, source.byteOffset, source.byteLength);
      let retainedStart = 0;
      for (const range of ranges) {
        const start = Math.min(range.start, activeCount);
        const end = Math.min(range.start + range.count, activeCount);
        if (this.summary.hasInRange(INVALID_RECORD, retainedStart, start - retainedStart)) return null;
        if (!rangeIsValid(records, start, end)) return null;
        retainedStart = end;
      }
      return this.summary.hasInRange(INVALID_RECORD, retainedStart, activeCount - retainedStart) ? null : ranges;
    } catch {
      // Detached producer storage rejects the candidate while preserving the capture.
      return null;
    }
  }

  protected copyRecords(source: ArrayBufferView, target: Uint8Array, range: RecordPublicationRange): void {
    const offset = range.start * this.#stride;
    const size = range.count * this.#stride;
    target.set(new Uint8Array(source.buffer, source.byteOffset + offset, size), offset);
    this.dirtyRanges.add(offset, size);
  }

  commit(start = 0, count?: number): void {
    if (!this.#source) return;
    assertCommitRange(start, count, this.capacity);
    const length = count ?? this.capacity - start;
    if (length) this.commitRange(this.#source, { start, count: length });
  }

  protected get ownedBytes(): Uint8Array | null {
    return this.storage.bytes;
  }

  getUploadBytes(): Uint8Array | null {
    return this.ready ? this.ownedBytes : null;
  }

  takeUploadRanges(): RangeInterval[] {
    return this.ready ? this.dirtyRanges.drain() : [];
  }

  protected recordIssues(): Set<RecordIssue> {
    const issues = new Set<RecordIssue>();
    if (this.strideMismatch) issues.add('layout-stride-mismatch');
    if (this.summary.has(INVALID_RECORD, this.effectiveCount)) issues.add('layout-value-invalid');
    return issues;
  }
}

/** Returns a byte view over an existing typed-array or data-view allocation. */
export function getArrayBufferViewBytes(view: ArrayBufferView): Uint8Array {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

/** Validates a changed record range against its allocation capacity. */
export function assertCommitRange(start: number, count: number | undefined, capacity: number): void {
  if (!isRecordCount(start, capacity)) {
    throw new RangeError('Commit start must be a nonnegative integer within capacity.');
  }
  if (count !== undefined && (!isRecordCount(count) || start + count > capacity)) {
    throw new RangeError('Commit count must be a nonnegative integer within capacity.');
  }
}
