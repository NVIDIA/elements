// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FlagPrefixIndex } from '../structures/flag-prefix-index.js';
import { RangeSet, type RangeInterval } from '../structures/range-set.js';
import {
  getPackedRecordState,
  isRecordCount,
  type AnyPackedRecordSource,
  type RecordPublicationRange
} from './packed-record-source.js';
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

interface RecordStorageOptions<Index> {
  stride: number;
  flags: number;
  label: 'marker' | 'streamed';
  format: string;
  index: Index;
}

interface SupplementalIndex<Index> {
  clone(): Index;
  reset(count: number): void;
}

export interface PreparedRecords<Index = undefined> {
  readonly bytes: Uint8Array;
  readonly format: string;
  readonly index: Index;
  readonly summary: FlagPrefixIndex;
}

export type PreparedSourceCache<Index = undefined> = WeakMap<
  AnyPackedRecordSource,
  { snapshot: PreparedRecords<Index>; version: number }
>;

/** Owns the captured generation, its validation index, and pending upload ranges together. */
export abstract class RecordStorage<Index extends SupplementalIndex<Index> | undefined = undefined> {
  protected abstract readonly preparedSources: PreparedSourceCache<Index>;
  protected packedBytes: Uint8Array | null = null;
  protected dataView: DataView | null = null;
  protected readonly dirtyRanges = new RangeSet();
  protected summary: FlagPrefixIndex;
  protected index: Index;
  protected version = 0;
  readonly #format: string;
  protected readonly stride: number;
  readonly #label: string;
  // Planar publication can replace the index while the packed bytes are still shared.
  #shared: 'none' | 'bytes' | 'snapshot' = 'none';
  #strideMismatch = false;
  #source: ArrayBufferView | null = null;
  #sourceCount?: number;

  protected constructor(options: RecordStorageOptions<Index>) {
    this.stride = options.stride;
    this.summary = new FlagPrefixIndex(options.flags);
    this.#label = options.label;
    this.#format = options.format;
    this.index = options.index;
  }

  abstract get ready(): boolean;
  abstract getIssues(): ReadonlySet<string>;
  abstract capturePublication(publication: PackedSourcePublication): boolean;
  protected abstract commitRange(source: ArrayBufferView, range: RecordPublicationRange): void;
  protected abstract validateRecords(): void;

  get source(): ArrayBufferView | null {
    return this.#source;
  }

  get capacity(): number {
    return (this.packedBytes?.byteLength ?? 0) / this.stride;
  }

  get sourceCount(): number {
    return this.#sourceCount ?? this.capacity;
  }

  get effectiveCount(): number {
    return this.#strideMismatch ? 0 : this.sourceCount;
  }

  getVersion(): number {
    return this.version;
  }

  setSourceCount(value: number | undefined): void {
    if (value !== undefined && !isRecordCount(value, this.capacity)) {
      throw new RangeError(`The ${this.#label} source count must be a nonnegative integer within capacity.`);
    }
    if (this.#sourceCount === value) return;
    this.#sourceCount = value;
    this.version++;
  }

  /** Reuse a captured generation while its producer can still track every edit. */
  replaceSource(source: AnyPackedRecordSource | null, count?: number): number {
    if (!source) {
      this.replace(null);
      return -1;
    }
    const active = count ?? source.count;
    const state = getPackedRecordState(source);
    if (!state)
      throw new TypeError(`Packed ${this.#label === 'marker' ? 'marker' : 'vertex'} source state is unavailable.`);
    const { bytes, cacheable, version } = state;
    const prepared = cacheable ? this.preparedSources.get(source) : undefined;
    if (prepared?.version === version) this.replace(bytes, active, prepared.snapshot);
    else {
      this.replace(bytes, active);
      const snapshot = cacheable && this.createPreparedSnapshot();
      if (snapshot) this.preparedSources.set(source, { snapshot, version });
    }
    return version;
  }

  replace(source: ArrayBufferView | null, count?: number, prepared?: PreparedRecords<Index>): void {
    this.#source = source;
    this.version++;
    this.dirtyRanges.clear();
    this.#strideMismatch = source !== null && source.byteLength % this.stride !== 0;
    this.#sourceCount = this.#strideMismatch ? count : undefined;
    if (!source || this.#strideMismatch) {
      this.detachIndexes();
      this.#install(null);
      this.summary.reset(0);
      this.index?.reset(0);
      return;
    }
    if (prepared?.format === this.#format && prepared.bytes.byteLength === source.byteLength) this.#adopt(prepared);
    else this.#copy(source);
    this.setSourceCount(count);
    this.dirtyRanges.add(0, source.byteLength);
  }

  #adopt(prepared: PreparedRecords<Index>): void {
    this.#install(prepared.bytes);
    this.summary = prepared.summary;
    this.index = prepared.index;
    this.#shared = 'snapshot';
  }

  #copy(source: ArrayBufferView): void {
    this.detachIndexes();
    const bytes = getArrayBufferViewBytes(source);
    const sameSize = this.packedBytes?.byteLength === bytes.byteLength;
    if (sameSize && this.packedBytes && this.#shared === 'none') this.packedBytes.set(bytes);
    else this.#install(bytes.slice());
    if (!sameSize) this.summary.reset(this.capacity);
    this.validateRecords();
  }

  #install(bytes: Uint8Array | null) {
    this.#shared = 'none';
    if (this.packedBytes === bytes) return;
    this.packedBytes = bytes;
    this.dataView = bytes && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  createPreparedSnapshot(): PreparedRecords<Index> | null {
    const bytes = this.packedBytes;
    if (!bytes || this.ownedBytes !== bytes) return null;
    this.#shared = 'snapshot';
    return { bytes, format: this.#format, index: this.index, summary: this.summary };
  }

  protected detachIndexes(): void {
    if (this.#shared !== 'snapshot') return;
    this.summary = this.summary.clone();
    this.index = this.index?.clone() ?? this.index;
    this.#shared = 'bytes';
  }

  protected writable(): Uint8Array | null {
    this.detachIndexes();
    if (this.#shared === 'bytes' && this.packedBytes) this.#install(this.packedBytes.slice());
    return this.packedBytes;
  }

  /** Check all active edits and retained gaps before allowing a consumer to write anything. */
  protected validatePublication(
    { activeCount, bytes, ranges }: PackedSourcePublication,
    rangeIsValid: (records: DataView, start: number, end: number) => boolean
  ): boolean {
    if (this.#strideMismatch || bytes.byteLength !== this.capacity * this.stride || activeCount > this.capacity)
      return false;
    try {
      const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let retainedStart = 0;
      for (const range of ranges) {
        const start = Math.min(range.start, activeCount);
        const end = Math.min(range.start + range.count, activeCount);
        if (this.summary.hasInRange(INVALID_RECORD, retainedStart, start - retainedStart)) return false;
        if (!rangeIsValid(records, start, end)) return false;
        retainedStart = end;
      }
      return !this.summary.hasInRange(INVALID_RECORD, retainedStart, activeCount - retainedStart);
    } catch {
      // Detached producer storage rejects the candidate while preserving the capture.
      return false;
    }
  }

  protected copyRecords(source: ArrayBufferView, target: Uint8Array, range: RecordPublicationRange): void {
    const offset = range.start * this.stride;
    const size = range.count * this.stride;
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
    return this.packedBytes;
  }

  getUploadBytes(): Uint8Array | null {
    return this.ready ? this.ownedBytes : null;
  }

  takeUploadRanges(): RangeInterval[] {
    return this.ready ? this.dirtyRanges.drain() : [];
  }

  protected recordIssues(): Set<RecordIssue> {
    const issues = new Set<RecordIssue>();
    if (this.#strideMismatch) issues.add('layout-stride-mismatch');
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
