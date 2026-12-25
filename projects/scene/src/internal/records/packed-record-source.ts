// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneFeatureIds } from '../interaction/feature-ids.js';
import { RangeSet } from '../structures/range-set.js';

export type PackedRecordKind = 'label' | 'line-vertex' | 'marker' | 'point' | 'triangle-vertex';

/** Selects the changed records and complete active prefix captured by a layer publication. */
export interface ScenePublishOptions {
  readonly activeCount?: number;
  readonly count?: number;
  readonly ranges?: never;
  readonly start?: number;
}

/**
 * Selects a single range or a batch of marker records. Each batch entry requires
 * nonnegative integer start and count within capacity. Overlapping and adjacent
 * ranges merge in any order. Gaps keep their captured geometry. An empty batch
 * selects no explicit edits. The active count defaults to the source count.
 */
export type SceneMarkerPublishOptions =
  | ScenePublishOptions
  | {
      readonly activeCount?: number;
      readonly count?: never;
      readonly ranges: readonly RecordPublicationRange[];
      readonly start?: never;
    };

export interface RecordPublicationRange {
  readonly count: number;
  readonly start: number;
}

export interface ResolvedRecordPublication {
  readonly activeCount: number;
  readonly ranges: readonly RecordPublicationRange[];
}

export const PACKED_RECORD_SOURCE = Symbol.for('nve.scene.packed-record-source');
export const PACKED_RECORD_STATE = Symbol.for('nve.scene.packed-record-state');

export interface PackedRecordState {
  readonly bytes: Uint8Array;
  readonly cacheable: boolean;
  readonly version: number;
}

interface PackedRecordSource<Kind extends PackedRecordKind = PackedRecordKind> {
  readonly capacity: number;
  readonly count: number;
  readonly mutableBytes: Uint8Array;
  readonly [PACKED_RECORD_SOURCE]: Kind;
}

/** Borrowed, explicitly typed packed bytes from an external producer. */
export interface ExternalPackedRecordSource<Kind extends PackedRecordKind = PackedRecordKind> {
  readonly bytes: Uint8Array;
  readonly capacity: number;
  readonly count: number;
  readonly kind: Kind;
  readonly featureIds: SceneFeatureIds | null;
}

export type ExternalMarkerSource = ExternalPackedRecordSource<'marker'>;
export type ExternalPointSource = ExternalPackedRecordSource<'point'>;
export type ExternalLineVertexSource = ExternalPackedRecordSource<'line-vertex'>;
export type ExternalTriangleVertexSource = ExternalPackedRecordSource<'triangle-vertex'>;
export interface ExternalLabelSource extends ExternalPackedRecordSource<'label'> {
  readonly texts: readonly string[];
}

export type AnyPackedRecordSource<Kind extends PackedRecordKind = PackedRecordKind> =
  | ExternalPackedRecordSource<Kind>
  | PackedRecordSource<Kind>;

export interface VersionedPackedRecordSource<
  Kind extends PackedRecordKind = PackedRecordKind
> extends PackedRecordSource<Kind> {
  readonly version: number;
  [PACKED_RECORD_STATE](): PackedRecordState;
}

const externalSources = new WeakMap<object, { readonly kind: PackedRecordKind; readonly state: PackedRecordState }>();

export function registerExternalPackedRecordSource<Kind extends PackedRecordKind>(
  source: ExternalPackedRecordSource<Kind>,
  state: PackedRecordState
): void {
  externalSources.set(source, { kind: source.kind, state });
}

export function getPackedRecordState(value: unknown): PackedRecordState | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const external = externalSources.get(value);
  if (external) return external.state;
  const readState: unknown = Reflect.get(value, PACKED_RECORD_STATE);
  if (!isStateReader(readState)) return undefined;
  const state = Reflect.apply(readState, value, []);
  if (typeof state !== 'object' || state === null) return undefined;
  const bytes: unknown = Reflect.get(state, 'bytes');
  const cacheable: unknown = Reflect.get(state, 'cacheable');
  const version: unknown = Reflect.get(state, 'version');
  return bytes instanceof Uint8Array && typeof cacheable === 'boolean' && typeof version === 'number'
    ? { bytes, cacheable, version }
    : undefined;
}

function isStateReader(value: unknown): value is (this: object) => unknown {
  return typeof value === 'function';
}

export function isPackedRecordSource(value: unknown): value is AnyPackedRecordSource {
  if (typeof value !== 'object' || value === null) return false;
  const external = externalSources.get(value);
  const capacity: unknown = Reflect.get(value, 'capacity');
  const count: unknown = Reflect.get(value, 'count');
  const bytes: unknown = getPackedRecordState(value)?.bytes ?? Reflect.get(value, 'bytes');
  const recognized = external !== undefined || typeof Reflect.get(value, PACKED_RECORD_SOURCE) === 'string';
  return recognized && bytes instanceof Uint8Array && isValidRecordRange(capacity, count);
}

export function getPackedRecordKind(source: AnyPackedRecordSource): PackedRecordKind {
  const external = externalSources.get(source);
  return external?.kind ?? sourceKind(source);
}

export function isExternalPackedRecordSource(value: unknown): value is ExternalPackedRecordSource {
  return typeof value === 'object' && value !== null && externalSources.has(value);
}

function sourceKind(source: AnyPackedRecordSource): PackedRecordKind {
  return Reflect.get(source, PACKED_RECORD_SOURCE) as PackedRecordKind;
}

function isValidRecordRange(capacity: unknown, count: unknown): boolean {
  return (
    typeof capacity === 'number' &&
    Number.isInteger(capacity) &&
    capacity >= 0 &&
    typeof count === 'number' &&
    Number.isInteger(count) &&
    count >= 0 &&
    count <= capacity
  );
}

interface RecordPublicationOptions {
  readonly capacity: number;
  readonly currentActiveCount: number;
  readonly requested?: SceneMarkerPublishOptions;
  readonly source?: AnyPackedRecordSource;
  readonly sourceActiveCount: number;
}

export function resolvePublishOptions(options: RecordPublicationOptions): ResolvedRecordPublication {
  const { requested } = options;
  if (requested && typeof requested === 'object' && 'ranges' in requested) {
    return resolveMarkerBatch(options, requested);
  }
  return resolveSingleRange(options);
}

function resolveSingleRange(options: RecordPublicationOptions): ResolvedRecordPublication {
  const { capacity, currentActiveCount, requested = {}, sourceActiveCount } = options;
  const activeCount = requested.activeCount ?? sourceActiveCount;
  assertRecordCount(activeCount, capacity, 'Published active count');
  const start = requested.start ?? 0;
  const count = requested.count ?? activeCount - start;
  assertRecordRange(start, count, capacity);
  const dirtyEnd = start + count;
  const ranges: RecordPublicationRange[] = count === 0 ? [] : [{ start, count }];
  if (activeCount > currentActiveCount) {
    if (count === 0) ranges.push({ start: currentActiveCount, count: activeCount - currentActiveCount });
    else if (dirtyEnd < currentActiveCount) {
      ranges.push({ start: currentActiveCount, count: activeCount - currentActiveCount });
    } else if (start > activeCount) {
      ranges.unshift({ start: currentActiveCount, count: activeCount - currentActiveCount });
    } else {
      const first = Math.min(start, currentActiveCount);
      ranges[0] = { start: first, count: Math.max(dirtyEnd, activeCount) - first };
    }
  }
  return { activeCount, ranges };
}

function resolveMarkerBatch(
  options: RecordPublicationOptions,
  requested: SceneMarkerPublishOptions
): ResolvedRecordPublication {
  const { capacity, currentActiveCount, source, sourceActiveCount } = options;
  if (!source || getPackedRecordKind(source) !== 'marker') {
    throw new TypeError('Published ranges are supported on marker layers.');
  }
  if ('start' in requested || 'count' in requested) {
    throw new TypeError('Publish options must select either ranges or start and count.');
  }
  const activeCount = requested.activeCount === undefined ? sourceActiveCount : requested.activeCount;
  assertRecordCount(activeCount, capacity, 'Published active count');

  const ranges = collectMarkerRanges(requested.ranges, capacity);
  if (activeCount > currentActiveCount) ranges.add(currentActiveCount, activeCount - currentActiveCount);
  return { activeCount, ranges: ranges.snapshot().map(({ offset, size }) => ({ start: offset, count: size })) };
}

function collectMarkerRanges(input: unknown, capacity: number): RangeSet {
  if (!Array.isArray(input)) throw new TypeError('Published ranges must be an array.');
  const entries: readonly unknown[] = input;
  const ranges = new RangeSet();
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object' || !('start' in entry) || !('count' in entry)) {
      throw new TypeError('Each published range must provide start and count.');
    }
    const { start, count } = entry;
    if (typeof start !== 'number' || typeof count !== 'number') {
      throw new TypeError('Published range start and count must be numbers.');
    }
    assertRecordRange(start, count, capacity);
    ranges.add(start, count);
  }
  return ranges;
}

function assertRecordCount(value: number, capacity: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > capacity) {
    throw new RangeError(`${label} must be a nonnegative integer within capacity.`);
  }
}

function assertRecordRange(start: number, count: number, capacity: number): void {
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 0 || start + count > capacity) {
    throw new RangeError('Published records must describe a nonnegative range within capacity.');
  }
}
