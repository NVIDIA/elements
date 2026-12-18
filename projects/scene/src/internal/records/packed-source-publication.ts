// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { publishSceneFeatureIds } from '../interaction/feature-ids.js';
import type { FlagPrefixIndex } from '../structures/flag-prefix-index.js';
import {
  getPackedRecordState,
  resolvePublishOptions,
  type AnyPackedRecordSource,
  type RecordPublicationRange,
  type SceneMarkerPublishOptions
} from './packed-record-source.js';

export interface PackedSourcePublication {
  readonly geometryChanged: boolean;
  readonly resolved: ReturnType<typeof resolvePublishOptions>;
  readonly sourceVersion: number;
  readonly visualChanged: boolean;
}

/** Per-consumer state for a captured packed source. */
export interface PackedPublicationState {
  sourceCount: number;
  sourceVersion: number;
  publicationError: boolean;
  readonly buffer: {
    capturePublication(bytes: Uint8Array, publication: PackedSourcePublication): boolean;
    setSourceCount(count: number): void;
  };
}

/** Validates the entire candidate before applying its ranges to this consumer. */
export function publishPackedRecords(
  state: PackedPublicationState,
  source: AnyPackedRecordSource,
  options: {
    requested?: SceneMarkerPublishOptions;
    unavailableStateMessage: string;
    capture?: (bytes: Uint8Array, publication: PackedSourcePublication) => boolean;
    commitRange?: (range: RecordPublicationRange) => void;
  }
): boolean {
  const previousError = state.publicationError;
  const publication = resolvePackedSourcePublication({
    currentActiveCount: state.sourceCount,
    currentSourceVersion: state.sourceVersion,
    requested: options.requested,
    source,
    unavailableStateMessage: options.unavailableStateMessage
  });
  const { activeCount, ranges } = publication.resolved;
  state.publicationError = !(options.capture
    ? options.capture(publication.bytes, publication)
    : state.buffer.capturePublication(publication.bytes, publication));
  if (state.publicationError) return !previousError;
  if (publication.geometryChanged && options.commitRange) {
    for (const range of ranges) options.commitRange(range);
  }
  state.sourceCount = activeCount;
  state.buffer.setSourceCount(activeCount);
  state.sourceVersion = publishPackedSourceGeneration(source, publication.sourceVersion);
  return previousError || publication.visualChanged;
}

/** Resolves one packed source generation without committing layer-specific state. */
export function resolvePackedSourcePublication(options: {
  readonly currentActiveCount: number;
  readonly currentSourceVersion: number;
  readonly requested: SceneMarkerPublishOptions | undefined;
  readonly source: AnyPackedRecordSource;
  readonly unavailableStateMessage: string;
}): PackedSourcePublication & { readonly bytes: Uint8Array } {
  const { currentActiveCount, currentSourceVersion, requested, source, unavailableStateMessage } = options;
  const resolved = resolvePublishOptions({
    capacity: source.capacity,
    currentActiveCount,
    requested,
    source,
    sourceActiveCount: source.count
  });
  const sourceState = getPackedRecordState(source);
  if (!sourceState) throw new TypeError(unavailableStateMessage);
  const geometryChanged =
    requested !== undefined || !sourceState.cacheable || sourceState.version !== currentSourceVersion;
  return {
    bytes: sourceState.bytes,
    geometryChanged,
    resolved,
    sourceVersion: sourceState.version,
    visualChanged: currentActiveCount !== resolved.activeCount || (geometryChanged && resolved.ranges.length > 0)
  };
}

interface PackedCaptureOptions {
  readonly commit: (ranges: readonly RecordPublicationRange[]) => void;
  readonly capacity: number;
  readonly invalidFlag: number;
  readonly publication: PackedSourcePublication;
  readonly rangeIsValid: (records: DataView, start: number, end: number) => boolean;
  readonly source: Uint8Array;
  readonly stride: number;
  readonly summary: FlagPrefixIndex;
}

/** Checks every active range before committing any of the producer edits. */
export function capturePackedPublication(options: PackedCaptureOptions): boolean {
  const { publication } = options;
  const ranges = publication.geometryChanged ? publication.resolved.ranges : [];
  if (!validCaptureRanges(options, ranges)) return false;
  if (ranges.length > 0) options.commit(ranges);
  return true;
}

function validCaptureRanges(options: PackedCaptureOptions, ranges: readonly RecordPublicationRange[]): boolean {
  const { capacity, invalidFlag, publication, rangeIsValid, source, stride, summary } = options;
  const { activeCount } = publication.resolved;
  try {
    if (source.byteLength !== capacity * stride || activeCount > capacity) return false;
    const records = new DataView(source.buffer, source.byteOffset, source.byteLength);
    let retainedStart = 0;
    for (const range of ranges) {
      const start = Math.min(range.start, activeCount);
      const end = Math.min(range.start + range.count, activeCount);
      if (summary.hasInRange(invalidFlag, retainedStart, start - retainedStart)) return false;
      if (!rangeIsValid(records, start, end)) return false;
      retainedStart = end;
    }
    return !summary.hasInRange(invalidFlag, retainedStart, activeCount - retainedStart);
  } catch {
    // Detached producer storage rejects the candidate while preserving the capture.
    return false;
  }
}

/** Adapts a layout-specific record check to a contiguous record interval. */
export function createRecordRangeValidator(stride: number, recordIsValid: (view: DataView, offset: number) => boolean) {
  return (records: DataView, start: number, end: number): boolean => {
    for (let index = start; index < end; index += 1) {
      if (!recordIsValid(records, index * stride)) return false;
    }
    return true;
  };
}

/** Publishes source identities and returns the matching packed geometry version. */
export function publishPackedSourceGeneration(source: AnyPackedRecordSource | null, sourceVersion?: number): number {
  if (source === null) return -1;
  publishSceneFeatureIds(source);
  return sourceVersion ?? getPackedRecordState(source)?.version ?? -1;
}
