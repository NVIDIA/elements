// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { POINT, vertexOffset } from '../../records/layouts/built-ins.js';
import { type FieldSpec, type LayoutDescriptor } from '../../records/layouts/define-layout.js';
import type { WriteDeferredRecords } from '../../records/packed-record-buffer.js';
import { isRecordCount, type RecordPublicationRange } from '../../records/packed-record-source.js';
import { createRecordRangeValidator, type PackedSourcePublication } from '../../records/packed-source-publication.js';
import type * as storage from '../../records/storage.js';
import {
  getArrayBufferViewBytes,
  INVALID_RECORD,
  OPAQUE_RECORD,
  TRANSPARENT_RECORD,
  RecordStorage
} from '../../records/storage.js';

export type VertexStreamIssue = storage.RecordIssue | 'triangles-count';

export interface PlanarPoints {
  readonly xyz: Float32Array;
  readonly rgba: Uint8Array;
}

export interface PreparedVertexSnapshot extends storage.PreparedRecords {
  readonly layoutName: string;
}

export interface VertexStreamRenderData extends storage.RecordRenderData {
  readonly planar?: boolean;
  readonly countLimit?: number;
  readonly capacity: number;
  readonly issues: ReadonlySet<VertexStreamIssue>;
  readonly version: number;
}

interface PlanarSnapshot {
  readonly bytes: Uint8Array;
  readonly count: number;
}

type VertexStreamStatus = Pick<VertexStreamRenderData, 'issues' | 'opaque' | 'ready' | 'transparent' | 'version'>;

const PACKED_COLOR_ALPHA_OFFSET = vertexOffset.color + 3;
const PLATFORM_IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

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

interface VertexRules {
  readonly classify?: (records: DataView, offset: number) => number;
  readonly validateRecord?: (records: DataView, offset: number) => boolean;
  readonly requireCountMultipleOf?: number;
}

/**
 * CPU-side staging for the point, line, and triangle wire layouts.
 *
 * This object validates the source without taking ownership. The bytes returned
 * for GPU upload always belong to this object, so producers can safely reuse
 * or mutate its source after replace/commit.
 */
export class VertexStreamBuffer extends RecordStorage {
  readonly layout: LayoutDescriptor;
  readonly #rules: VertexRules;
  readonly #positionOffset: number;
  readonly #positionWidth: number;
  readonly #colorOffset?: number;
  readonly #packed: boolean;
  readonly #validateRange: ReturnType<typeof createRecordRangeValidator>;

  #planes?: PlanarSnapshot;
  #sparePlanes?: Uint8Array;
  #status?: VertexStreamStatus;
  #count: number | undefined;

  protected override get ownedBytes(): Uint8Array | null {
    return this.#planes?.bytes ?? this.storage.bytes;
  }

  constructor(layout: LayoutDescriptor, options: VertexRules = {}) {
    super(layout.stride, 3, 'streamed');
    this.layout = layout;
    this.#rules = { ...options };
    this.#positionOffset = layout.fields.position?.offset ?? 0;
    this.#positionWidth = getPositionWidth(layout.fields.position);
    this.#colorOffset = layout.fields.color?.offset;
    this.#packed = !options.classify && !options.validateRecord && hasPackedPrefix(layout);
    this.#validateRange = createRecordRangeValidator(
      layout.stride,
      (view, offset) => (this.#scanRecordFlagsIn(view, offset) & INVALID_RECORD) === 0
    );
    if (
      options.requireCountMultipleOf !== undefined &&
      (!Number.isInteger(options.requireCountMultipleOf) || options.requireCountMultipleOf < 1)
    ) {
      throw new RangeError('The count divisor must be a positive integer.');
    }
  }

  get count(): number | undefined {
    return this.#count;
  }

  override get effectiveCount(): number {
    const sourceCount = super.effectiveCount;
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
    this.#replace(source, sourceCount);
  }

  replacePrepared(source: ArrayBufferView, prepared: PreparedVertexSnapshot, sourceCount?: number): void {
    if (source.byteLength !== prepared.bytes.byteLength || this.layout.name !== prepared.layoutName) {
      this.replace(source, sourceCount);
      return;
    }
    this.#replace(source, sourceCount, prepared);
  }

  #replace(source: ArrayBufferView | null, sourceCount?: number, prepared?: PreparedVertexSnapshot): void {
    // A detached producer can still request its last generation through a packed view.
    this.#planes = undefined;
    this.#sparePlanes = undefined;
    this.replaceRecords(source, sourceCount, prepared);
    if (this.#count !== undefined && this.#count > this.capacity) this.setCount(undefined);
  }

  createPreparedSnapshot(): PreparedVertexSnapshot | null {
    if (this.#planes) return null;
    const records = this.captureRecords();
    return records && { ...records, layoutName: this.layout.name };
  }

  setCount(value: number | undefined): void {
    if (value !== undefined && !isRecordCount(value, this.capacity)) {
      throw new RangeError('The streamed vertex count must be a nonnegative integer within capacity.');
    }
    if (this.#count !== value) {
      this.#count = value;
      this.version += 1;
    }
  }

  protected commitRange(
    source: ArrayBufferView,
    range: RecordPublicationRange,
    options: { validatedPasses?: number; replacesActivePrefix?: boolean } = {}
  ): void {
    const { count } = range;
    const { validatedPasses, replacesActivePrefix } = options;
    const ownedBytes = this.writable();
    if (!ownedBytes) return;
    if (this.#planes) {
      const retainedCount = count === this.capacity || replacesActivePrefix ? 0 : this.#planes.count;
      this.#leavePlanarLayout(ownedBytes, retainedCount);
    }
    this.copyRecords(source, ownedBytes, range);
    if (validatedPasses === undefined) this.validateRecords(range);
    else this.#commitPackedPasses(ownedBytes, range, validatedPasses);
    this.version += 1;
  }

  #leavePlanarLayout(ownedBytes: Uint8Array, retainedCount: number): void {
    const snapshot = this.#planes;
    if (!snapshot) return;
    this.#planes = undefined;
    this.dirtyRanges.clear();
    // Count growth always recaptures the newly exposed records from the producer.
    if (retainedCount === 0) return;
    packSnapshot(ownedBytes, snapshot.bytes, { start: 0, count: retainedCount });
    this.dirtyRanges.add(0, retainedCount * POINT.stride);
  }

  #commitPackedPasses(bytes: Uint8Array, { start, count }: RecordPublicationRange, passes: number): void {
    if (count === this.capacity && passes !== (OPAQUE_RECORD | TRANSPARENT_RECORD)) {
      this.summary.finishInitialFlags(passes);
      return;
    }
    const end = start + count;
    for (let index = start; index < end; index += 1) {
      const alpha = bytes[index * this.layout.stride + PACKED_COLOR_ALPHA_OFFSET];
      this.summary.updateFlags(index, alpha === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD);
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
    this.detachIndexes();
    // Growth validates newly exposed records before their flags affect rendering.
    this.summary.finishInitialFlags(flags);
    this.dirtyRanges.clear();
    if (count * POINT.stride === bytes.byteLength) {
      this.dirtyRanges.add(0, bytes.byteLength);
    } else {
      this.dirtyRanges.add(0, count * 12);
      this.dirtyRanges.add(getPlanarColorOffset(bytes), count * 4);
    }
    this.version += 1;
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
    if (source.byteLength !== this.capacity * POINT.stride || source !== this.source) return false;
    const passes = packPlanarPoints(source, planar, count);
    if (passes & INVALID_RECORD) return false;
    if (count > 0)
      this.commitRange(source, { start: 0, count }, { validatedPasses: passes, replacesActivePrefix: true });
    return true;
  }

  /** Validates only published records and uses retained flags for the rest of the candidate. */
  capturePublication(source: Uint8Array, publication: PackedSourcePublication): boolean {
    const { activeCount } = publication.resolved;
    if (this.#rules.requireCountMultipleOf !== undefined && activeCount % this.#rules.requireCountMultipleOf !== 0)
      return false;
    // Reuse validation only when the producer cannot change the bytes between scan and copy.
    const packed = this.#packed && source === this.source && source.buffer instanceof ArrayBuffer;
    let passes = 0;
    const ranges = this.validatedRanges(
      source,
      publication,
      packed
        ? (view, start, end) => {
            passes |= scanPackedPasses(view, { start, count: end - start }, this.layout.stride);
            return (passes & INVALID_RECORD) === 0;
          }
        : this.#validateRange
    );
    if (!ranges) return false;
    for (const range of ranges) {
      if (packed && range.start + range.count <= activeCount)
        this.commitRange(source, range, { validatedPasses: passes });
      else this.commit(range.start, range.count);
    }
    return true;
  }

  getVersion(): number {
    return this.version;
  }

  hasTransparency(count: number, evenOnly = false): boolean {
    return this.summary.has(TRANSPARENT_RECORD, count, evenOnly);
  }

  hasOpacity(count: number, evenOnly = false): boolean {
    return this.summary.has(OPAQUE_RECORD, count, evenOnly);
  }

  toRenderData(options: { consumeUploadRanges?: boolean } = {}): VertexStreamRenderData {
    const consumeUploadRanges = options.consumeUploadRanges ?? true;
    const status = this.#getStatus();
    return {
      ...status,
      bytes: status.ready ? this.ownedBytes : null,
      planar: this.#planes !== undefined,
      capacity: this.capacity,
      count: status.ready ? this.effectiveCount : 0,
      countLimit: this.#count,
      uploadRanges: consumeUploadRanges ? this.takeUploadRanges() : []
    };
  }

  protected validateRecords(range?: RecordPublicationRange): void {
    const bytes = this.ownedBytes;
    const { start, count } = range ?? { start: 0, count: this.capacity };
    const end = start + count;
    const full = count === this.capacity;
    const records = this.storage.dataView;
    if (!bytes || !records) return;
    if (this.#packed) {
      const passes = scanPackedPasses(records, { start, count }, this.layout.stride);
      if (!(passes & INVALID_RECORD)) {
        this.#commitPackedPasses(bytes, { start, count }, passes);
        return;
      }
    }
    for (let index = start; index < end; index++) {
      const flags = this.#scanRecordFlagsIn(records, index * this.layout.stride);
      if (full) this.summary.setInitialFlags(index, flags);
      else this.summary.updateFlags(index, flags);
    }
    if (full) this.summary.finishInitialFlags();
  }

  #scanRecordFlagsIn(records: DataView, offset: number): number {
    const { classify, validateRecord } = this.#rules;
    const invalid =
      hasInvalidPosition(records, offset + this.#positionOffset, this.#positionWidth) ||
      (validateRecord && !validateRecord(records, offset));
    // A transparent vertex can interpolate with an opaque neighbor into a visible fragment.
    const passes = classify
      ? classify(records, offset)
      : this.#colorOffset === undefined || records.getUint8(offset + this.#colorOffset + 3) === 255
        ? OPAQUE_RECORD
        : TRANSPARENT_RECORD;
    return invalid ? passes | INVALID_RECORD : passes;
  }

  hasCountIssue(): boolean {
    return this.getIssues().has('triangles-count');
  }

  #getStatus(): VertexStreamStatus {
    if (this.#status?.version === this.version) return this.#status;
    const count = this.effectiveCount;
    const issues: Set<VertexStreamIssue> = this.recordIssues();
    const divisor = this.#rules.requireCountMultipleOf;
    if (divisor !== undefined && !issues.size && count % divisor !== 0) issues.add('triangles-count');
    const ready = !issues.size;
    this.#status = {
      issues,
      opaque: ready && this.hasOpacity(count),
      ready,
      transparent: ready && this.hasTransparency(count),
      version: this.version
    };
    return this.#status;
  }
}

function hasPackedPrefix(layout: LayoutDescriptor): boolean {
  const position = layout.fields.position;
  const color = layout.fields.color;
  return (
    PLATFORM_IS_LITTLE_ENDIAN &&
    layout.stride % Float32Array.BYTES_PER_ELEMENT === 0 &&
    position?.type === 'f32x3' &&
    position.offset === 0 &&
    color?.type === 'unorm8x4' &&
    color.offset === 12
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
function scanPackedPasses(view: DataView, range: RecordPublicationRange, stride: number): number {
  let passes = 0;
  const end = (range.start + range.count) * stride;
  for (let offset = range.start * stride; offset < end; offset += stride) {
    const sum = view.getFloat32(offset, true) + view.getFloat32(offset + 4, true) + view.getFloat32(offset + 8, true);
    if (!Number.isFinite(sum)) return INVALID_RECORD;
    passes |= view.getUint8(offset + PACKED_COLOR_ALPHA_OFFSET) === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD;
  }
  return passes;
}

function assertSource(source: ArrayBufferView | null): void {
  if (source !== null && !ArrayBuffer.isView(source)) {
    throw new TypeError('A streamed vertex source must be an ArrayBufferView or null.');
  }
}
