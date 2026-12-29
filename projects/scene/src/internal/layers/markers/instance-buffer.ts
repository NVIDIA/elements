// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { PRIMITIVE_ENCLOSING_RADII } from '../../math/primitive-bounds.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getFieldOffset } from '../../records/layouts/define-layout.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import { createRecordRangeValidator, type PackedSourcePublication } from '../../records/packed-source-publication.js';
import { INVALID_RECORD, RecordStorage, type RecordIssue, type PreparedRecords } from '../../records/storage.js';
import { MarkerBoundsIndex, type MarkerBounds, type MarkerBoundsSource } from './bounds.js';

export interface PreparedMarkerSnapshot extends PreparedRecords {
  readonly bounds: MarkerBoundsIndex;
  readonly kind: PrimitiveKind;
}

interface MarkerAlphaStatus {
  readonly count: number;
  readonly opaqueFace: boolean;
  readonly opaqueOutline: boolean;
  readonly partialFace: boolean;
  readonly partialOutline: boolean;
  readonly version: number;
  readonly visibleOutline: boolean;
}

interface MarkerBoundsStatus {
  readonly bounds: MarkerBounds | null;
  readonly count: number;
  readonly version: number;
}

const validateMarkerRange = createRecordRangeValidator(MARKER.stride, markerRecordIsValid);
const POSITION_OFFSET = getFieldOffset(MARKER, 'position');
const ORIENTATION_OFFSET = getFieldOffset(MARKER, 'orientation');
const SCALE_OFFSET = getFieldOffset(MARKER, 'scale');
const FACE_ALPHA_OFFSET = getFieldOffset(MARKER, 'color') + 3;
const OUTLINE_ALPHA_OFFSET = getFieldOffset(MARKER, 'outline-color') + 3;
const PLATFORM_IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const PARTIAL_FACE_ALPHA = 2;
const PARTIAL_OUTLINE_ALPHA = 4;
const VISIBLE_OUTLINE_ALPHA = 8;
const OPAQUE_FACE_ALPHA = 16;
const OPAQUE_OUTLINE_ALPHA = 32;

export class MarkerInstanceBuffer extends RecordStorage {
  #alphaStatus?: MarkerAlphaStatus;
  #bounds: MarkerBoundsIndex;
  #boundsStatus?: MarkerBoundsStatus;
  readonly #kind: PrimitiveKind;
  #status?: { issues: ReadonlySet<RecordIssue>; version: number };

  /** Bounds each record with the local bounds of the primitive kind that its layer draws. */
  constructor(kind: PrimitiveKind) {
    super(MARKER.stride, 6, 'marker');
    this.#kind = kind;
    this.#bounds = new MarkerBoundsIndex(PRIMITIVE_ENCLOSING_RADII[kind]);
  }

  get ready(): boolean {
    return this.getIssues().size === 0;
  }

  replace(source: ArrayBufferView | null, sourceCount?: number): void {
    this.replaceRecords(source, sourceCount);
    if (!source || this.strideMismatch) this.#bounds.reset(0);
  }

  /** Share immutable bytes and indexes only when the primitive bounds agree. */
  replacePrepared(source: ArrayBufferView, prepared: PreparedMarkerSnapshot, sourceCount?: number): void {
    if (source.byteLength !== prepared.bytes.byteLength || prepared.kind !== this.#kind) {
      this.replace(source, sourceCount);
      return;
    }
    this.#bounds = prepared.bounds;
    this.replaceRecords(source, sourceCount, prepared);
  }

  createPreparedSnapshot(): PreparedMarkerSnapshot | null {
    const records = this.captureRecords();
    return records && { ...records, bounds: this.#bounds, kind: this.#kind };
  }

  protected override detachIndexes(): void {
    if (this.shared) this.#bounds = this.#bounds.clone();
    super.detachIndexes();
  }

  protected commitRange(source: ArrayBufferView, range: RecordPublicationRange): void {
    const ownedBytes = this.writable();
    if (!ownedBytes) return;
    this.copyRecords(source, ownedBytes, range);
    this.#refreshCommittedRecords(ownedBytes, range.start, range.count);
    this.version += 1;
  }

  /** Checks the candidate before modifying captured bytes, bounds, or validity flags. */
  capturePublication(source: Uint8Array, publication: PackedSourcePublication): boolean {
    const ranges = this.validatedRanges(source, publication, validateMarkerRange);
    if (!ranges) return false;
    if (ranges.length === 1 && ranges[0]) this.commitRange(source, ranges[0]);
    else if (ranges.length) this.#commitBatch(source, ranges);
    return true;
  }

  #commitBatch(source: Uint8Array, ranges: readonly RecordPublicationRange[]): void {
    const ownedBytes = this.writable();
    if (!ownedBytes) return;
    const boundsSource = this.#getBoundsSource(ownedBytes);
    for (const range of ranges) {
      this.copyRecords(source, ownedBytes, range);
      this.#refreshCommittedFlags(boundsSource, range.start, range.count);
    }
    this.#bounds.updateRanges({ ...boundsSource, ranges, recordCount: this.capacity });
    this.version += 1;
  }

  #refreshCommittedRecords(ownedBytes: Uint8Array, start: number, count: number): void {
    const recordCount = ownedBytes.byteLength / MARKER.stride;
    if (start === 0 && count === recordCount) {
      this.validateRecords(true);
      return;
    }
    const source = this.#getBoundsSource(ownedBytes);
    if (count === 1) this.summary.updateFlags(start, this.#scanRecordFlags(start, source));
    else this.#refreshCommittedFlags(source, start, count);
    this.#bounds.updateBlocks({ ...source, count, recordCount, start });
  }

  #refreshCommittedFlags(source: MarkerBoundsSource, start: number, count: number): void {
    for (let index = start; index < start + count; index += 1) {
      this.summary.updateFlagsBatched(index, this.#scanRecordFlags(index, source));
    }
  }

  getIssues(): ReadonlySet<RecordIssue> {
    if (this.#status?.version !== this.version) this.#status = { issues: this.recordIssues(), version: this.version };
    return this.#status.issues;
  }

  hasPartialFaceAlpha(count: number): boolean {
    return this.getAlphaStatus(count).partialFace;
  }

  hasOpaqueFaceAlpha(count: number): boolean {
    return this.getAlphaStatus(count).opaqueFace;
  }

  hasPartialOutlineAlpha(count: number): boolean {
    return this.getAlphaStatus(count).partialOutline;
  }

  hasOpaqueOutlineAlpha(count: number): boolean {
    return this.getAlphaStatus(count).opaqueOutline;
  }

  hasVisibleOutlineAlpha(count: number): boolean {
    return this.getAlphaStatus(count).visibleOutline;
  }

  getBounds(count: number): MarkerBounds | null {
    const resolvedCount = Math.min(Math.max(0, count), this.capacity);
    if (this.#boundsStatus?.version === this.version && this.#boundsStatus.count === resolvedCount) {
      return this.#boundsStatus.bounds;
    }
    const bytes = this.storage.bytes;
    const bounds = bytes ? this.#bounds.getBounds(resolvedCount, this.#getBoundsSource(bytes)) : null;
    this.#boundsStatus = { bounds, count: resolvedCount, version: this.version };
    return bounds;
  }

  #scanRecordFlags(index: number, source: MarkerBoundsSource, bounds?: MarkerBoundsIndex): number {
    const { bytes, view, floats } = source;
    const offset = index * MARKER.stride;
    const flags = markerAlphaFlags(bytes, offset);
    const visible = flags ? bounds : undefined;
    const valid = floats
      ? validateFloats(floats, index * (MARKER.stride / 4), index, visible)
      : view && markerRecordIsValid(view, offset, index, visible);
    return valid ? flags : flags | INVALID_RECORD;
  }

  protected validateRecords(reused: boolean): void {
    const bytes = this.storage.bytes;
    if (!bytes) return;
    const source = this.#getBoundsSource(bytes);
    const count = this.capacity;
    this.#bounds.reset(count);
    if (reused && count === 1) {
      this.summary.updateFlags(0, this.#scanRecordFlags(0, source, this.#bounds));
      return;
    }
    for (let index = 0; index < count; index++) {
      const flags = this.#scanRecordFlags(index, source, this.#bounds);
      if (reused) this.summary.updateFlagsBatched(index, flags);
      else this.summary.setInitialFlags(index, flags);
    }
    if (!reused) this.summary.finishInitialFlags();
  }

  getAlphaStatus(count: number): MarkerAlphaStatus {
    if (this.#alphaStatus?.version === this.version && this.#alphaStatus.count === count) return this.#alphaStatus;
    this.#alphaStatus = {
      count,
      opaqueFace: this.summary.has(OPAQUE_FACE_ALPHA, count),
      opaqueOutline: this.summary.has(OPAQUE_OUTLINE_ALPHA, count),
      partialFace: this.summary.has(PARTIAL_FACE_ALPHA, count),
      partialOutline: this.summary.has(PARTIAL_OUTLINE_ALPHA, count),
      version: this.version,
      visibleOutline: this.summary.has(VISIBLE_OUTLINE_ALPHA, count)
    };
    return this.#alphaStatus;
  }

  #getBoundsSource(bytes: Uint8Array): MarkerBoundsSource {
    return { bytes, floats: PLATFORM_IS_LITTLE_ENDIAN ? this.storage.float32 : null, view: this.storage.dataView };
  }
}

// eslint-disable-next-line max-params, max-statements -- @hotpath This bulk-validation loop reuses scalars to avoid per-record allocations.
function markerRecordIsValid(view: DataView, offset: number, index?: number, bounds?: MarkerBoundsIndex): boolean {
  const x = view.getFloat32(offset + POSITION_OFFSET, true);
  const y = view.getFloat32(offset + POSITION_OFFSET + 4, true);
  const z = view.getFloat32(offset + POSITION_OFFSET + 8, true);
  const rotation = offset + ORIENTATION_OFFSET;
  const qx = view.getFloat32(rotation, true);
  const qy = view.getFloat32(rotation + 4, true);
  const qz = view.getFloat32(rotation + 8, true);
  const qw = view.getFloat32(rotation + 12, true);
  const sx = view.getFloat32(offset + SCALE_OFFSET, true);
  const sy = view.getFloat32(offset + SCALE_OFFSET + 4, true);
  const sz = view.getFloat32(offset + SCALE_OFFSET + 8, true);
  const lengthSquared = qx * qx + qy * qy + qz * qz + qw * qw;
  const valid = Number.isFinite(x + y + z + qx + qy + qz + qw + sx + sy + sz) && lengthSquared !== 0;
  // Only owned records have an index. Candidate validation must leave producer bytes intact.
  if (index === undefined) return valid;
  if (valid && lengthSquared !== 1) {
    const inverse = 1 / Math.sqrt(lengthSquared);
    view.setFloat32(rotation, qx * inverse, true);
    view.setFloat32(rotation + 4, qy * inverse, true);
    view.setFloat32(rotation + 8, qz * inverse, true);
    view.setFloat32(rotation + 12, qw * inverse, true);
  }
  if (bounds && Number.isFinite(x + y + z + sx + sy + sz)) {
    bounds.includeRecordValues(index, x, y, z, Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz)));
  }
  return valid;
}

function readComponent(values: Float32Array, index: number): number {
  return values[index] ?? Number.NaN;
}

// Keep the owned Float32Array scan monomorphic. Producer views can start at any byte offset.
// eslint-disable-next-line max-params, max-statements -- @hotpath Scalar loads avoid per-record allocations.
function validateFloats(values: Float32Array, offset: number, index: number, bounds?: MarkerBoundsIndex): boolean {
  const x = readComponent(values, offset);
  const y = readComponent(values, offset + 1);
  const z = readComponent(values, offset + 2);
  const qx = readComponent(values, offset + 3);
  const qy = readComponent(values, offset + 4);
  const qz = readComponent(values, offset + 5);
  const qw = readComponent(values, offset + 6);
  const sx = readComponent(values, offset + 7);
  const sy = readComponent(values, offset + 8);
  const sz = readComponent(values, offset + 9);
  const lengthSquared = qx * qx + qy * qy + qz * qz + qw * qw;
  const valid = Number.isFinite(x + y + z + qx + qy + qz + qw + sx + sy + sz) && lengthSquared !== 0;
  if (valid && lengthSquared !== 1) {
    const inverse = 1 / Math.sqrt(lengthSquared);
    values[offset + 3] = qx * inverse;
    values[offset + 4] = qy * inverse;
    values[offset + 5] = qz * inverse;
    values[offset + 6] = qw * inverse;
  }
  if (bounds && Number.isFinite(x + y + z + sx + sy + sz)) {
    bounds.includeRecordValues(index, x, y, z, Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz)));
  }
  return valid;
}

function markerAlphaFlags(bytes: Uint8Array, offset: number): number {
  const faceAlpha = bytes[offset + FACE_ALPHA_OFFSET] ?? 0;
  const outlineAlpha = bytes[offset + OUTLINE_ALPHA_OFFSET] ?? 0;
  return (
    (faceAlpha > 0 && faceAlpha < 255 ? PARTIAL_FACE_ALPHA : 0) |
    (outlineAlpha > 0 && outlineAlpha < 255 ? PARTIAL_OUTLINE_ALPHA : 0) |
    (outlineAlpha > 0 ? VISIBLE_OUTLINE_ALPHA : 0) |
    (faceAlpha === 255 ? OPAQUE_FACE_ALPHA : 0) |
    (outlineAlpha === 255 ? OPAQUE_OUTLINE_ALPHA : 0)
  );
}
