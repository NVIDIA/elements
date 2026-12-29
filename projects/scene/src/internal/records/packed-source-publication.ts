// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID } from '../diagnostics/errors.js';
import { diagnosticReporterService } from '../diagnostics/reporter.service.js';
import { publishSceneFeatureIds } from '../interaction/feature-ids.js';
import type * as sources from './packed-record-source.js';
import { getPackedRecordState, resolvePublishOptions } from './packed-record-source.js';
import type { RecordIssue } from './storage.js';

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
  source: sources.AnyPackedRecordSource,
  options: {
    requested?: sources.SceneMarkerPublishOptions;
    unavailableStateMessage: string;
    capture?: (bytes: Uint8Array, publication: PackedSourcePublication) => boolean;
    commitRange?: (range: sources.RecordPublicationRange) => void;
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
  readonly requested: sources.SceneMarkerPublishOptions | undefined;
  readonly source: sources.AnyPackedRecordSource;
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
export function publishPackedSourceGeneration(
  source: sources.AnyPackedRecordSource | null,
  sourceVersion?: number
): number {
  if (source === null) return -1;
  publishSceneFeatureIds(source);
  return sourceVersion ?? getPackedRecordState(source)?.version ?? -1;
}

/** Report stride and value failures in the same order for each packed source. */
export function reportRecordIssues(
  element: HTMLElement,
  state: { readonly publicationError: boolean; readonly buffer: { getIssues(): ReadonlySet<string> } },
  messages: Record<RecordIssue, string>
): void {
  const issues = state.buffer.getIssues();
  for (const code of [LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID] as const) {
    const active = issues.has(code) || (code === LAYOUT_VALUE_INVALID && state.publicationError);
    diagnosticReporterService.update(element, code, { active, message: messages[code] });
  }
}
