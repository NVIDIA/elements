// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID, TRIANGLES_COUNT } from '../../diagnostics/errors.js';
import { POINT } from '../../records/layouts/built-ins.js';
import { getFieldOffset, type FieldSpec, type LayoutDescriptor } from '../../records/layouts/define-layout.js';
import type { WriteDeferredRecords } from '../../records/packed-record-buffer.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import {
  capturePackedPublication,
  createRecordRangeValidator,
  type PackedSourcePublication
} from '../../records/packed-source-publication.js';
import { assertCommitRange, getArrayBufferViewBytes } from '../../records/storage.js';
import { CopyOnWriteBytes } from '../../structures/copy-on-write-bytes.js';
import { FlagPrefixIndex } from '../../structures/flag-prefix-index.js';
import { RangeSet, type RangeInterval } from '../../structures/range-set.js';

export type VertexStreamIssue = typeof LAYOUT_STRIDE_MISMATCH | typeof LAYOUT_VALUE_INVALID | typeof TRIANGLES_COUNT;

export interface PlanarPoints {
  readonly xyz: Float32Array;
  readonly rgba: Uint8Array;
}

export interface PreparedVertexSnapshot {
  readonly bytes: Uint8Array;
  readonly layoutName: string;
  readonly structuralIssues: ReadonlySet<VertexStreamIssue>;
  readonly summary: FlagPrefixIndex;
}

export interface VertexStreamRenderData {
  readonly planar?: boolean;
  readonly bytes: Uint8Array | null;
  readonly count: number;
  readonly countLimit?: number;
  readonly capacity: number;
  readonly opaque: boolean;
  readonly ready: boolean;
  readonly transparent: boolean;
  readonly uploadRanges: readonly RangeInterval[];
  readonly issues: ReadonlySet<VertexStreamIssue>;
  readonly version: number;
}

interface PlanarSnapshot {
  readonly bytes: Uint8Array;
  readonly count: number;
}

interface VertexStreamStatus {
  readonly issues: ReadonlySet<VertexStreamIssue>;
  readonly opaque: boolean;
  readonly ready: boolean;
  readonly transparent: boolean;
  readonly version: number;
}

const INVALID_RECORD = 1;
const TRANSPARENT_RECORD = 2;
const OPAQUE_RECORD = 4;
const PACKED_POSITION_COLOR_STRIDE = POINT.stride;
const PACKED_COLOR_ALPHA_OFFSET = getFieldOffset(POINT, 'color') + 3;
const PLATFORM_IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

function readRecordAlpha(bytes: Uint8Array, byteOffset: number, colorOffset: number | undefined): number {
  return colorOffset === undefined ? 255 : (bytes[byteOffset + colorOffset + 3] ?? 0);
}

function hasInvalidPosition(records: DataView, offset: number, width: number): boolean {
  for (let component = 0; component < width; component += 1) {
    if (!Number.isFinite(records.getFloat32(offset + component * 4, true))) return true;
  }
  return false;
}

function getPositionWidth(position: Readonly<FieldSpec> | undefined): number {
  if (!position) return 0;
  return position.type === 'f32x3' ? 3 : position.type === 'f32x2' ? 2 : 1;
}

// eslint-disable-next-line max-params -- @hotpath The default scan takes scalar layout fields and skips custom callbacks in the record loop.
function validateDefaultRecords(
  start: number,
  count: number,
  bytes: Uint8Array,
  records: DataView,
  summary: FlagPrefixIndex,
  stride: number,
  positionOffset: number,
  positionWidth: number,
  colorOffset: number | undefined
): void {
  const end = start + count;
  for (let index = start; index < end; index += 1) {
    const byteOffset = index * stride;
    let invalid = false;
    for (let component = 0; component < positionWidth; component += 1) {
      if (!Number.isFinite(records.getFloat32(byteOffset + positionOffset + component * 4, true))) {
        invalid = true;
        break;
      }
    }
    const alpha = readRecordAlpha(bytes, byteOffset, colorOffset);
    const flags =
      (invalid ? INVALID_RECORD : 0) | (alpha < 255 ? TRANSPARENT_RECORD : 0) | (alpha === 255 ? OPAQUE_RECORD : 0);
    summary.updateFlagsBatched(index, flags);
  }
}

/**
 * CPU-side staging for the point, line, and triangle wire layouts.
 *
 * This object validates the source without taking ownership. The bytes returned
 * for GPU upload always belong to this object, so producers can safely reuse
 * or mutate its source after replace/commit.
 */
export class VertexStreamBuffer {
  readonly layout: LayoutDescriptor;
  readonly opaqueRecord: ((records: DataView, byteOffset: number) => boolean) | undefined;
  readonly requireCountMultipleOf: number | undefined;
  readonly transparentRecord: ((records: DataView, byteOffset: number) => boolean) | undefined;
  readonly validateRecord: ((records: DataView, byteOffset: number) => boolean) | undefined;
  readonly #usePackedPositionColorScan: boolean;

  readonly #dirtyRanges = new RangeSet();
  #source: ArrayBufferView | null = null;
  #planes?: PlanarSnapshot;
  #sparePlanes?: Uint8Array;
  #sourceCount: number | undefined;
  #status?: VertexStreamStatus;
  readonly #structuralIssues = new Set<VertexStreamIssue>();
  #summary = new FlagPrefixIndex(3);
  #summaryShared = false;
  readonly #storage = new CopyOnWriteBytes();
  #count: number | undefined;
  #version = 0;

  get #ownedBytes(): Uint8Array | null {
    return this.#planes?.bytes ?? this.#storage.bytes;
  }

  get #ownedFloats(): Float32Array | null {
    return this.#usePackedPositionColorScan ? this.#storage.float32 : null;
  }

  get #ownedView(): DataView | null {
    return this.#storage.dataView;
  }

  constructor(
    layout: LayoutDescriptor,
    options: {
      requireCountMultipleOf?: number;
      opaqueRecord?: (records: DataView, byteOffset: number) => boolean;
      transparentRecord?: (records: DataView, byteOffset: number) => boolean;
      validateRecord?: (records: DataView, byteOffset: number) => boolean;
    } = {}
  ) {
    this.layout = layout;
    this.opaqueRecord = options.opaqueRecord;
    this.requireCountMultipleOf = options.requireCountMultipleOf;
    this.transparentRecord = options.transparentRecord;
    this.validateRecord = options.validateRecord;
    this.#usePackedPositionColorScan = usesPackedPositionColorScan(layout, options);
    if (
      options.requireCountMultipleOf !== undefined &&
      (!Number.isInteger(options.requireCountMultipleOf) || options.requireCountMultipleOf < 1)
    ) {
      throw new RangeError('The count divisor must be a positive integer.');
    }
  }

  get source(): ArrayBufferView | null {
    return this.#source;
  }

  get count(): number | undefined {
    return this.#count;
  }

  get capacity(): number {
    return (this.#ownedBytes?.byteLength ?? 0) / this.layout.stride;
  }

  get effectiveCount(): number {
    const sourceCount = this.#sourceCount ?? this.capacity;
    return Math.min(this.#count ?? sourceCount, sourceCount);
  }

  get ready(): boolean {
    return this.#getStatus().ready;
  }

  get transparent(): boolean {
    return this.#getStatus().transparent;
  }

  get opaque(): boolean {
    return this.#getStatus().opaque;
  }

  replace(source: ArrayBufferView | null, sourceCount?: number): void {
    assertSource(source);
    this.#source = source;
    this.#sourceCount = undefined;
    this.#resetValidation();
    this.#version += 1;
    if (source === null) {
      this.#clearOwnedSource(0);
      return;
    }
    if (!this.#hasValidStride(source)) {
      return;
    }
    this.#replaceValidSource(source, sourceCount);
  }

  /** Shares validated immutable bytes and indexes until this buffer changes. */
  replacePrepared(source: ArrayBufferView, sourceCount: number | undefined, prepared: PreparedVertexSnapshot): void {
    if (source.byteLength !== prepared.bytes.byteLength || this.layout.name !== prepared.layoutName) {
      this.replace(source, sourceCount);
      return;
    }
    this.#source = source;
    this.#sourceCount = undefined;
    this.#resetValidation();
    this.#version += 1;
    this.#copyPreparedData(prepared);
    this.setSourceCount(sourceCount);
    this.#resetCountIfOutOfBounds(this.capacity);
    this.#dirtyRanges.add(0, prepared.bytes.byteLength);
  }

  /** Captures immutable validated bytes for reuse by compatible layer buffers. */
  createPreparedSnapshot(): PreparedVertexSnapshot | null {
    if (this.#planes) return null;
    const bytes = this.#storage.captureSnapshot();
    if (!bytes) return null;
    this.#summaryShared = true;
    return {
      bytes,
      layoutName: this.layout.name,
      structuralIssues: new Set(this.#structuralIssues),
      summary: this.#summary
    };
  }

  #copyPreparedData(prepared: PreparedVertexSnapshot): void {
    this.#storage.adopt(prepared.bytes);
    this.#summary = prepared.summary;
    this.#summaryShared = true;
    for (const issue of prepared.structuralIssues) this.#structuralIssues.add(issue);
  }

  #replaceValidSource(source: ArrayBufferView, sourceCount: number | undefined): void {
    const reusedStorage = this.#copySourceBytes(getArrayBufferViewBytes(source));
    if (reusedStorage && !this.#usePackedPositionColorScan) {
      this.#validateRecordRange(0, this.capacity);
    } else {
      this.#summary.reset(this.capacity);
      this.#validateAllRecords();
    }
    this.setSourceCount(sourceCount);
    this.#resetCountIfOutOfBounds(this.capacity);
    this.#dirtyRanges.add(0, this.#ownedBytes?.byteLength ?? 0);
  }

  #copySourceBytes(sourceBytes: Uint8Array): boolean {
    this.#replaceSharedSummary();
    return this.#storage.replace(sourceBytes);
  }

  setCount(value: number | undefined): void {
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > this.capacity)) {
      throw new RangeError('The streamed vertex count must be a nonnegative integer within capacity.');
    }
    if (this.#count !== value) {
      this.#count = value;
      this.#version += 1;
    }
  }

  setSourceCount(value: number | undefined): void {
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > this.capacity)) {
      throw new RangeError('The streamed source count must be a nonnegative integer within capacity.');
    }
    if (this.#sourceCount !== value) {
      this.#sourceCount = value;
      this.#version += 1;
    }
  }

  /** Commit a range after the producer mutates its source in place. */
  commit(start = 0, count?: number): void {
    if (this.#source === null) {
      return;
    }
    assertCommitRange(start, count, this.capacity);
    const resolvedCount = count ?? this.capacity - start;
    if (resolvedCount > 0) this.#commitRange(this.#source, { start, count: resolvedCount });
  }

  #commitRange(
    source: ArrayBufferView,
    range: RecordPublicationRange,
    options: { validatedPasses?: number; replacesActivePrefix?: boolean } = {}
  ): void {
    const { start, count } = range;
    const { validatedPasses, replacesActivePrefix } = options;
    const ownedBytes = this.#ensureMutableState();
    if (!ownedBytes) return;
    if (this.#planes) {
      const retainedCount = count === this.capacity || replacesActivePrefix ? 0 : this.#planes.count;
      this.#leavePlanarLayout(ownedBytes, retainedCount);
    }
    const offset = start * this.layout.stride;
    const size = count * this.layout.stride;
    ownedBytes.set(new Uint8Array(source.buffer, source.byteOffset + offset, size), offset);
    if (validatedPasses === undefined) this.#validateRecordRange(start, count);
    else this.#commitPackedPasses(ownedBytes, range, validatedPasses);
    this.#dirtyRanges.add(offset, size);
    this.#version += 1;
  }

  #leavePlanarLayout(ownedBytes: Uint8Array, retainedCount: number): void {
    const snapshot = this.#planes;
    if (!snapshot) return;
    this.#planes = undefined;
    this.#dirtyRanges.clear();
    // Count growth always recaptures the newly exposed records from the producer.
    if (retainedCount === 0) return;
    packSnapshot(ownedBytes, snapshot.bytes, { start: 0, count: retainedCount });
    this.#dirtyRanges.add(0, retainedCount * POINT.stride);
  }

  #commitPackedPasses(bytes: Uint8Array, { start, count }: RecordPublicationRange, passes: number): void {
    if (count === this.capacity && passes !== (OPAQUE_RECORD | TRANSPARENT_RECORD)) {
      this.#summary.finishInitialFlags(passes);
      return;
    }
    const end = start + count;
    for (let index = start; index < end; index += 1) {
      const alpha = bytes[index * PACKED_POSITION_COLOR_STRIDE + PACKED_COLOR_ALPHA_OFFSET];
      this.#summary.updateFlagsBatched(index, alpha === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD);
    }
  }

  getIssues(): ReadonlySet<VertexStreamIssue> {
    return this.#getStatus().issues;
  }

  /** Retains the active XYZ and RGBA prefixes in capacity-sized planes. */
  capturePlanes(planar: PlanarPoints, count: number): WriteDeferredRecords | undefined {
    const flags = this.#getPlanarFlags(planar, count);
    if (!flags) return;
    const bytes = this.#planes?.bytes ?? new Uint8Array(this.capacity * POINT.stride);
    copyPlanes(bytes, planar);
    return this.#commitPlanes({ bytes, count }, flags);
  }

  /** Captures the next generation without touching the current render data. */
  preparePlanes(planar: PlanarPoints, count: number): number {
    const flags = this.#getPlanarFlags(planar, count);
    if (flags) {
      this.#sparePlanes ??= new Uint8Array(this.capacity * POINT.stride);
      copyPlanes(this.#sparePlanes, planar);
    }
    return flags;
  }

  /** Rotates the live and spare allocations after validating the preparation ticket. */
  publishPreparedPlanes(flags: number, count: number): WriteDeferredRecords | undefined {
    const bytes = this.#sparePlanes;
    if (!bytes) return;
    this.#sparePlanes = this.#planes?.bytes;
    return this.#commitPlanes({ bytes, count }, flags);
  }

  #commitPlanes(snapshot: PlanarSnapshot, flags: number): WriteDeferredRecords {
    const { bytes, count } = snapshot;
    this.#planes = snapshot;
    this.#replaceSharedSummary();
    // Growth validates newly exposed records before their flags affect rendering.
    this.#summary.finishInitialFlags(flags);
    this.#dirtyRanges.clear();
    if (count * POINT.stride === bytes.byteLength) {
      this.#dirtyRanges.add(0, bytes.byteLength);
    } else {
      this.#dirtyRanges.add(0, count * 12);
      this.#dirtyRanges.add(getPlanarColorOffset(bytes), count * 4);
    }
    this.#version += 1;
    return (target, range) => packSnapshot(target, bytes, range);
  }

  #getPlanarFlags({ xyz, rgba }: PlanarPoints, count: number): number {
    if (
      !PLATFORM_IS_LITTLE_ENDIAN ||
      !count ||
      count > this.capacity ||
      !(xyz.buffer instanceof ArrayBuffer) ||
      !(rgba.buffer instanceof ArrayBuffer)
    )
      return 0;
    if (xyz.byteLength !== count * 12 || rgba.byteLength !== count * 4) return 0;
    return uniformPlanarFlags(xyz, rgba, count);
  }

  capturePlanar(source: Uint8Array, planar: PlanarPoints, count: number): boolean {
    if (source.byteLength !== this.capacity * POINT.stride || source !== this.#source) return false;
    const passes = packPlanarPoints(source, planar, count);
    if (passes & INVALID_RECORD) return false;
    if (count > 0)
      this.#commitRange(source, { start: 0, count }, { validatedPasses: passes, replacesActivePrefix: true });
    return true;
  }

  /** Validates only published records and uses retained flags for the rest of the candidate. */
  capturePublication(source: Uint8Array, publication: PackedSourcePublication): boolean {
    const { activeCount } = publication.resolved;
    if (this.#structuralIssues.size !== 0) return false;
    if (this.requireCountMultipleOf !== undefined && activeCount % this.requireCountMultipleOf !== 0) return false;
    // Reuse validation only when the producer cannot change the bytes between scan and copy.
    const packed = this.#usePackedPositionColorScan && source === this.#source && source.buffer instanceof ArrayBuffer;
    let passes = 0;
    return capturePackedPublication({
      capacity: this.capacity,
      commit: ranges => {
        for (const range of ranges) {
          if (packed && range.start + range.count <= activeCount)
            this.#commitRange(source, range, { validatedPasses: passes });
          else this.commit(range.start, range.count);
        }
      },
      invalidFlag: INVALID_RECORD,
      publication,
      rangeIsValid: packed
        ? (view, start, end) => {
            passes |= scanPackedPasses(view, start, end);
            return (passes & INVALID_RECORD) === 0;
          }
        : createRecordRangeValidator(this.layout.stride, (view, offset) => !this.#recordIsInvalidIn(view, offset)),
      source,
      stride: this.layout.stride,
      summary: this.#summary
    });
  }

  getUploadBytes(): Uint8Array | null {
    return this.ready ? this.#ownedBytes : null;
  }

  takeUploadRanges(): RangeInterval[] {
    if (!this.ready) {
      return [];
    }
    return this.#dirtyRanges.drain();
  }

  getVersion(): number {
    return this.#version;
  }

  hasTransparency(count: number, evenOnly = false): boolean {
    return this.#summary.has(TRANSPARENT_RECORD, count, evenOnly);
  }

  hasOpacity(count: number, evenOnly = false): boolean {
    return this.#summary.has(OPAQUE_RECORD, count, evenOnly);
  }

  toRenderData(options: { consumeUploadRanges?: boolean } = {}): VertexStreamRenderData {
    const consumeUploadRanges = options.consumeUploadRanges ?? true;
    const status = this.#getStatus();
    return {
      bytes: status.ready ? this.#ownedBytes : null,
      planar: this.#planes !== undefined,
      capacity: this.capacity,
      count: status.ready ? this.effectiveCount : 0,
      countLimit: this.#count,
      issues: status.issues,
      opaque: status.opaque,
      ready: status.ready,
      transparent: status.transparent,
      uploadRanges: consumeUploadRanges ? this.takeUploadRanges() : [],
      version: this.#version
    };
  }

  #validateRecordRange(start: number, count: number): void {
    const bytes = this.#ownedBytes;
    if (!bytes) return;
    const floats = this.#ownedFloats;
    if (!floats) {
      this.#validateLayoutRange(start, count, bytes);
      return;
    }
    if (count === 1) {
      this.#summary.updateFlags(start, packedPositionColorFlags(bytes, floats, start));
      return;
    }
    const end = start + count;
    for (let index = start; index < end; index += 1) {
      this.#summary.updateFlagsBatched(index, packedPositionColorFlags(bytes, floats, index));
    }
  }

  #validateLayoutRange(start: number, count: number, bytes: Uint8Array): void {
    const records = this.#ownedView;
    if (!records) return;
    if (count === 1) {
      this.#summary.updateFlags(start, this.#scanRecordFlagsIn(start, bytes, records));
      return;
    }
    const { fields, stride } = this.layout;
    const offset = fields.position?.offset ?? 0;
    const width = getPositionWidth(fields.position);
    const colorOffset = fields.color?.offset;
    if (usesDefaultRecordRules(this)) {
      validateDefaultRecords(start, count, bytes, records, this.#summary, stride, offset, width, colorOffset);
      return;
    }
    this.#validateCustomRecords(bytes, records, { start, count, stride, offset, width, colorOffset });
  }

  #validateCustomRecords(
    bytes: Uint8Array,
    records: DataView,
    range: { start: number; count: number; stride: number; offset: number; width: number; colorOffset?: number }
  ): void {
    const { start, count, stride, offset, width, colorOffset } = range;
    const { opaqueRecord, transparentRecord, validateRecord } = this;
    const end = start + count;
    for (let index = start; index < end; index += 1) {
      const byteOffset = index * stride;
      const invalid =
        hasInvalidPosition(records, byteOffset + offset, width) ||
        (validateRecord !== undefined && !validateRecord(records, byteOffset));
      const alpha = readRecordAlpha(bytes, byteOffset, colorOffset);
      const opaque = opaqueRecord ? opaqueRecord(records, byteOffset) : alpha === 255;
      const transparent = transparentRecord ? transparentRecord(records, byteOffset) : alpha < 255;
      this.#summary.updateFlagsBatched(
        index,
        (invalid ? INVALID_RECORD : 0) | (transparent ? TRANSPARENT_RECORD : 0) | (opaque ? OPAQUE_RECORD : 0)
      );
    }
  }

  #scanRecordFlagsIn(index: number, bytes: Uint8Array, records: DataView): number {
    const byteOffset = index * this.layout.stride;
    return (
      (this.#recordIsInvalidIn(records, byteOffset) ? INVALID_RECORD : 0) |
      this.#renderFlags(bytes, records, byteOffset)
    );
  }

  #recordIsInvalidIn(records: DataView, byteOffset: number): boolean {
    const position = this.layout.fields.position;
    if (position) {
      const width = getPositionWidth(position);
      if (hasInvalidPosition(records, byteOffset + position.offset, width)) return true;
    }
    return this.validateRecord !== undefined && !this.validateRecord(records, byteOffset);
  }

  #renderFlags(bytes: Uint8Array, records: DataView, byteOffset: number): number {
    const alpha = readRecordAlpha(bytes, byteOffset, this.layout.fields.color?.offset);
    const opaque = this.#recordIsOpaque(records, byteOffset, alpha);
    const transparent = this.#recordIsTransparent(records, byteOffset, alpha);
    return (transparent ? TRANSPARENT_RECORD : 0) | (opaque ? OPAQUE_RECORD : 0);
  }

  #recordIsOpaque(records: DataView, byteOffset: number, alpha: number): boolean {
    if (this.opaqueRecord) return this.opaqueRecord(records, byteOffset);
    return alpha === 255;
  }

  #recordIsTransparent(records: DataView, byteOffset: number, alpha: number): boolean {
    if (this.transparentRecord) return this.transparentRecord(records, byteOffset);
    // Zero-alpha vertices can interpolate with opaque triangle vertices into visible translucent fragments.
    return alpha < 255;
  }

  #ensureMutableState(): Uint8Array | null {
    const bytes = this.#storage.writable();
    if (this.#summaryShared) {
      this.#summary = this.#summary.clone();
      this.#summaryShared = false;
    }
    return bytes;
  }

  #replaceSharedSummary(): void {
    if (this.#summaryShared) this.#summary = this.#summary.clone();
    this.#summaryShared = false;
  }

  #resetValidation(): void {
    // A detached producer can still request its last generation through a packed view.
    this.#planes = undefined;
    this.#sparePlanes = undefined;
    this.#dirtyRanges.clear();
    this.#status = undefined;
    this.#structuralIssues.clear();
  }

  hasCountIssue(): boolean {
    return (
      this.requireCountMultipleOf !== undefined &&
      this.#structuralIssues.size === 0 &&
      !this.#summary.has(INVALID_RECORD, this.effectiveCount) &&
      this.effectiveCount % this.requireCountMultipleOf !== 0
    );
  }

  #resetCountIfOutOfBounds(capacity: number): void {
    if (this.#count !== undefined && this.#count > capacity) {
      this.#count = undefined;
      this.#version += 1;
    }
  }

  #clearOwnedSource(capacity: number): void {
    this.#replaceSharedSummary();
    this.#storage.clear();
    this.#summary.reset(0);
    this.#resetCountIfOutOfBounds(capacity);
  }

  #hasValidStride(source: ArrayBufferView): boolean {
    if (source.byteLength % this.layout.stride === 0) {
      return true;
    }
    this.#structuralIssues.add(LAYOUT_STRIDE_MISMATCH);
    this.#clearOwnedSource(0);
    return false;
  }

  #validateAllRecords(): void {
    const bytes = this.#ownedBytes;
    const floats = this.#ownedFloats;
    if (this.#usePackedPositionColorScan && bytes && floats) {
      const uniformFlags = this.#initializePackedPositionColorRecords(bytes, floats);
      this.#summary.finishInitialFlags(uniformFlags ?? undefined);
      return;
    }
    const records = this.#ownedView;
    if (!bytes || !records) return;
    const count = bytes.byteLength / this.layout.stride;
    for (let index = 0; index < count; index += 1) {
      this.#summary.setInitialFlags(index, this.#scanRecordFlagsIn(index, bytes, records));
    }
    this.#summary.finishInitialFlags();
  }

  #initializePackedPositionColorRecords(bytes: Uint8Array, floats: Float32Array): number | null {
    let uniformFlags: number | undefined;
    let uniform = true;
    const count = bytes.byteLength / this.layout.stride;
    for (let index = 0; index < count; index += 1) {
      const flags = packedPositionColorFlags(bytes, floats, index);
      this.#summary.setInitialFlags(index, flags);
      if (uniformFlags === undefined) uniformFlags = flags;
      else if (uniformFlags !== flags) uniform = false;
    }
    return uniform ? (uniformFlags ?? 0) : null;
  }

  #getStatus(): VertexStreamStatus {
    if (this.#status?.version === this.#version) return this.#status;
    const count = this.effectiveCount;
    const invalid = this.#summary.has(INVALID_RECORD, count);
    const readyWithoutCountIssue = this.#structuralIssues.size === 0 && !invalid;
    const countIssue =
      this.requireCountMultipleOf !== undefined && readyWithoutCountIssue && count % this.requireCountMultipleOf !== 0;
    const issues = new Set<VertexStreamIssue>(this.#structuralIssues);
    if (invalid) issues.add(LAYOUT_VALUE_INVALID);
    if (countIssue) issues.add(TRIANGLES_COUNT);
    const ready = readyWithoutCountIssue && !countIssue;
    const passes = this.#getPassStatus(count, ready);
    this.#status = {
      issues,
      opaque: passes.opaque,
      ready,
      transparent: passes.transparent,
      version: this.#version
    };
    return this.#status;
  }

  #getPassStatus(count: number, ready: boolean): { readonly opaque: boolean; readonly transparent: boolean } {
    if (!ready) return { opaque: false, transparent: false };
    return {
      opaque: this.#summary.has(OPAQUE_RECORD, count),
      transparent: this.#summary.has(TRANSPARENT_RECORD, count)
    };
  }
}

function usesPackedPositionColorScan(
  layout: LayoutDescriptor,
  options: {
    readonly opaqueRecord?: (records: DataView, byteOffset: number) => boolean;
    readonly transparentRecord?: (records: DataView, byteOffset: number) => boolean;
    readonly validateRecord?: (records: DataView, byteOffset: number) => boolean;
  }
): boolean {
  const position = layout.fields.position;
  const color = layout.fields.color;
  const canonicalLayout =
    PLATFORM_IS_LITTLE_ENDIAN &&
    layout.stride === PACKED_POSITION_COLOR_STRIDE &&
    position?.type === 'f32x3' &&
    position.offset === 0 &&
    color?.type === 'unorm8x4' &&
    color.offset === 12;
  return canonicalLayout && usesDefaultRecordRules(options);
}

function usesDefaultRecordRules(options: {
  readonly opaqueRecord?: (records: DataView, byteOffset: number) => boolean;
  readonly transparentRecord?: (records: DataView, byteOffset: number) => boolean;
  readonly validateRecord?: (records: DataView, byteOffset: number) => boolean;
}): boolean {
  return (
    options.opaqueRecord === undefined &&
    options.transparentRecord === undefined &&
    options.validateRecord === undefined
  );
}

function uniformPlanarFlags(positions: Float32Array, colors: Uint8Array, count: number): number {
  const opaque = colors[3] === 255;
  let index = 0;
  // Check four points per branch. Finite float32 coordinates cannot overflow a double.
  for (; index + 4 <= count; index += 4) {
    const offset = index * 3;
    const sum =
      coordinateSum(positions, offset) +
      coordinateSum(positions, offset + 3) +
      coordinateSum(positions, offset + 6) +
      coordinateSum(positions, offset + 9);
    if (!Number.isFinite(sum) || !hasUniformAlpha(colors, index * 4, opaque)) return 0;
  }
  for (; index < count; index++) {
    if (!Number.isFinite(coordinateSum(positions, index * 3)) || (colors[index * 4 + 3] === 255) !== opaque) return 0;
  }
  return opaque ? OPAQUE_RECORD : TRANSPARENT_RECORD;
}

function coordinateSum(positions: Float32Array, offset: number): number {
  return (positions[offset] ?? NaN) + (positions[offset + 1] ?? NaN) + (positions[offset + 2] ?? NaN);
}

function hasUniformAlpha(colors: Uint8Array, offset: number, opaque: boolean): boolean {
  return (
    (colors[offset + 3] === 255) === opaque &&
    (colors[offset + 7] === 255) === opaque &&
    (colors[offset + 11] === 255) === opaque &&
    (colors[offset + 15] === 255) === opaque
  );
}

function copyPlanes(snapshot: Uint8Array, { xyz, rgba }: PlanarPoints): void {
  snapshot.set(getArrayBufferViewBytes(xyz));
  snapshot.set(rgba, getPlanarColorOffset(snapshot));
}

function getPlanarColorOffset(snapshot: Uint8Array): number {
  return (snapshot.byteLength / POINT.stride) * 12;
}

function packSnapshot(bytes: Uint8Array, snapshot: Uint8Array, { start, count }: RecordPublicationRange): void {
  const xyz = new Float32Array(snapshot.buffer, snapshot.byteOffset + start * 12, count * 3);
  const colorOffset = snapshot.byteOffset + getPlanarColorOffset(snapshot) + start * 4;
  const rgba = new Uint8Array(snapshot.buffer, colorOffset, count * 4);
  packPlanarPoints(bytes.subarray(start * POINT.stride), { xyz, rgba }, count);
}

/** Write the complete producer edit even when a coordinate invalidates the candidate snapshot. */
function packPlanarPoints(bytes: Uint8Array, { xyz, rgba }: PlanarPoints, count: number): number {
  const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const colors = new DataView(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  let passes = 0;
  for (let index = 0, offset = 0; index < count; index++, offset += POINT.stride) {
    const positionX = xyz[index * 3] ?? NaN;
    const positionY = xyz[index * 3 + 1] ?? NaN;
    const positionZ = xyz[index * 3 + 2] ?? NaN;
    // Three finite float32 values cannot overflow a JavaScript number.
    if (!Number.isFinite(positionX + positionY + positionZ)) passes |= INVALID_RECORD;
    const color = colors.getUint32(index * 4, true);
    records.setFloat32(offset, positionX, true);
    records.setFloat32(offset + 4, positionY, true);
    records.setFloat32(offset + 8, positionZ, true);
    records.setUint32(offset + 12, color, true);
    passes |= color >>> 24 === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD;
  }
  return passes;
}

/** Checks finite xyz coordinates and collects the required opacity passes for a packed range. */
function scanPackedPasses(view: DataView, start: number, end: number): number {
  let passes = 0;
  for (let index = start; index < end; index += 1) {
    const offset = index * PACKED_POSITION_COLOR_STRIDE;
    if (
      !Number.isFinite(view.getFloat32(offset, true)) ||
      !Number.isFinite(view.getFloat32(offset + 4, true)) ||
      !Number.isFinite(view.getFloat32(offset + 8, true))
    )
      return INVALID_RECORD;
    passes |= view.getUint8(offset + PACKED_COLOR_ALPHA_OFFSET) === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD;
  }
  return passes;
}

function packedPositionColorFlags(bytes: Uint8Array, floats: Float32Array, index: number): number {
  const floatOffset = index * (PACKED_POSITION_COLOR_STRIDE / Float32Array.BYTES_PER_ELEMENT);
  const invalid =
    !Number.isFinite(floats[floatOffset]) ||
    !Number.isFinite(floats[floatOffset + 1]) ||
    !Number.isFinite(floats[floatOffset + 2]);
  const alpha = bytes[index * PACKED_POSITION_COLOR_STRIDE + PACKED_COLOR_ALPHA_OFFSET] ?? 0;
  return (invalid ? INVALID_RECORD : 0) | (alpha < 255 ? TRANSPARENT_RECORD : 0) | (alpha === 255 ? OPAQUE_RECORD : 0);
}

function assertSource(source: ArrayBufferView | null): void {
  if (source !== null && !ArrayBuffer.isView(source)) {
    throw new TypeError('A streamed vertex source must be an ArrayBufferView or null.');
  }
}
