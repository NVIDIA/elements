// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID } from '../../diagnostics/errors.js';
import { PRIMITIVE_ENCLOSING_RADII } from '../../math/primitive-bounds.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getFieldOffset } from '../../records/layouts/define-layout.js';
import type { RecordPublicationRange } from '../../records/packed-record-source.js';
import {
  capturePackedPublication,
  createRecordRangeValidator,
  type PackedSourcePublication
} from '../../records/packed-source-publication.js';
import { assertCommitRange, getArrayBufferViewBytes } from '../../records/storage.js';
import { CopyOnWriteBytes } from '../../structures/copy-on-write-bytes.js';
import { readInBounds } from '../../structures/dense-array.js';
import { FlagPrefixIndex } from '../../structures/flag-prefix-index.js';
import { RangeSet, type RangeInterval } from '../../structures/range-set.js';
import { MarkerBoundsIndex, type MarkerBounds } from './bounds.js';

type MarkerInstanceIssue = typeof LAYOUT_STRIDE_MISMATCH | typeof LAYOUT_VALUE_INVALID;

export interface PreparedMarkerSnapshot {
  readonly bounds: MarkerBoundsIndex;
  readonly bytes: Uint8Array;
  readonly kind: PrimitiveKind;
  readonly structuralIssues: ReadonlySet<MarkerInstanceIssue>;
  readonly summary: FlagPrefixIndex;
}

interface MarkerInstanceStatus {
  readonly issues: ReadonlySet<MarkerInstanceIssue>;
  readonly ready: boolean;
  readonly version: number;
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

interface MarkerBoundsSource {
  readonly bytes: Uint8Array;
  readonly floats: Float32Array | null;
  readonly view: DataView | null;
}

const POSITION_OFFSET = getFieldOffset(MARKER, 'position');
const ORIENTATION_OFFSET = getFieldOffset(MARKER, 'orientation');
const SCALE_OFFSET = getFieldOffset(MARKER, 'scale');
const FACE_ALPHA_OFFSET = getFieldOffset(MARKER, 'color') + 3;
const OUTLINE_ALPHA_OFFSET = getFieldOffset(MARKER, 'outline-color') + 3;
const FLOATS_PER_RECORD = MARKER.stride / Float32Array.BYTES_PER_ELEMENT;
const PLATFORM_IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
const INVALID_RECORD = 1;
const PARTIAL_FACE_ALPHA = 2;
const PARTIAL_OUTLINE_ALPHA = 4;
const VISIBLE_OUTLINE_ALPHA = 8;
const OPAQUE_FACE_ALPHA = 16;
const OPAQUE_OUTLINE_ALPHA = 32;

export class MarkerInstanceBuffer {
  #alphaStatus?: MarkerAlphaStatus;
  #bounds: MarkerBoundsIndex;
  #boundsShared = false;
  #boundsStatus?: MarkerBoundsStatus;
  readonly #dirtyRanges = new RangeSet();
  readonly #kind: PrimitiveKind;
  #source: ArrayBufferView | null = null;
  #sourceCount: number | undefined;
  #status?: MarkerInstanceStatus;
  readonly #structuralIssues = new Set<MarkerInstanceIssue>();
  #summary = new FlagPrefixIndex(6);
  #summaryShared = false;
  readonly #storage = new CopyOnWriteBytes();
  #version = 0;

  /** Bounds each record with the local bounds of the primitive kind that its layer draws. */
  constructor(kind: PrimitiveKind) {
    this.#kind = kind;
    this.#bounds = new MarkerBoundsIndex(PRIMITIVE_ENCLOSING_RADII[kind]);
  }

  get #ownedBytes(): Uint8Array | null {
    return this.#storage.bytes;
  }

  get #ownedFloats(): Float32Array | null {
    return PLATFORM_IS_LITTLE_ENDIAN ? this.#storage.float32 : null;
  }

  get #ownedView(): DataView | null {
    return PLATFORM_IS_LITTLE_ENDIAN ? null : this.#storage.dataView;
  }

  get source(): ArrayBufferView | null {
    return this.#source;
  }

  get capacity(): number {
    return (this.#ownedBytes?.byteLength ?? 0) / MARKER.stride;
  }

  get ready(): boolean {
    return this.#getStatus().ready;
  }

  get effectiveCount(): number {
    return this.#sourceCount ?? this.capacity;
  }

  replace(source: ArrayBufferView | null, sourceCount?: number): void {
    this.#source = source;
    this.#sourceCount = undefined;
    this.#resetValidation();
    this.#version += 1;
    if (source === null) {
      this.#clearOwnedSource();
      return;
    }
    if (source.byteLength % MARKER.stride !== 0) {
      this.#rejectSourceStride();
      return;
    }
    this.#replaceValidSource(source, sourceCount);
  }

  /** Shares validated immutable bytes and indexes until this buffer changes. Other primitive kinds rebuild bounds. */
  replacePrepared(source: ArrayBufferView, prepared: PreparedMarkerSnapshot, sourceCount?: number): void {
    if (source.byteLength !== prepared.bytes.byteLength || prepared.kind !== this.#kind) {
      this.replace(source, sourceCount);
      return;
    }
    this.#source = source;
    this.#resetValidation();
    this.#version += 1;
    this.#restorePreparedSnapshot(prepared);
    this.setSourceCount(sourceCount);
    this.#dirtyRanges.add(0, prepared.bytes.byteLength);
  }

  #restorePreparedSnapshot(prepared: PreparedMarkerSnapshot): void {
    this.#storage.adopt(prepared.bytes);
    this.#bounds = prepared.bounds;
    this.#boundsShared = true;
    this.#summary = prepared.summary;
    this.#summaryShared = true;
    for (const issue of prepared.structuralIssues) this.#structuralIssues.add(issue);
  }

  /** Captures immutable validated bytes for reuse by compatible layer buffers. */
  createPreparedSnapshot(): PreparedMarkerSnapshot | null {
    const bytes = this.#storage.captureSnapshot();
    if (!bytes) return null;
    this.#boundsShared = true;
    this.#summaryShared = true;
    return {
      bounds: this.#bounds,
      bytes,
      kind: this.#kind,
      structuralIssues: new Set(this.#structuralIssues),
      summary: this.#summary
    };
  }

  #replaceValidSource(source: ArrayBufferView, sourceCount: number | undefined): void {
    const sourceBytes = getArrayBufferViewBytes(source);
    const reusedStorage = this.#copySourceBytes(sourceBytes);
    if (reusedStorage) {
      this.#revalidateAllRecords();
    } else {
      this.#summary.reset(this.capacity);
      this.#validateAllRecords();
    }
    this.setSourceCount(sourceCount);
    this.#dirtyRanges.add(0, sourceBytes.byteLength);
  }

  setSourceCount(value: number | undefined): void {
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > this.capacity)) {
      throw new RangeError('The marker source count must be a nonnegative integer within capacity.');
    }
    if (this.#sourceCount !== value) {
      this.#sourceCount = value;
      this.#version += 1;
    }
  }

  #copySourceBytes(sourceBytes: Uint8Array): boolean {
    this.#replaceSharedIndexes();
    return this.#storage.replace(sourceBytes);
  }

  #clearOwnedSource(): void {
    this.#replaceSharedIndexes();
    this.#storage.clear();
    this.#bounds.reset(0);
    this.#summary.reset(0);
  }

  #rejectSourceStride(): void {
    this.#clearOwnedSource();
    this.#structuralIssues.add(LAYOUT_STRIDE_MISMATCH);
  }

  commit(start = 0, count?: number): void {
    if (this.#source === null) {
      return;
    }
    assertCommitRange(start, count, this.capacity);
    const resolvedCount = count ?? this.capacity - start;
    if (resolvedCount === 0) return;
    this.#commitSingleRange(getArrayBufferViewBytes(this.#source), { start, count: resolvedCount });
  }

  #commitSingleRange(source: Uint8Array, range: RecordPublicationRange): void {
    const ownedBytes = this.#ensureMutableState();
    if (!ownedBytes) return;
    this.#copyRecords(source, ownedBytes, range);
    this.#refreshCommittedRecords(ownedBytes, range.start, range.count);
    this.#version += 1;
  }

  /** Checks the candidate before modifying captured bytes, bounds, or validity flags. */
  capturePublication(source: Uint8Array, publication: PackedSourcePublication): boolean {
    return (
      this.#structuralIssues.size === 0 &&
      capturePackedPublication({
        commit: ranges => this.#commitPublication(source, ranges),
        capacity: this.capacity,
        invalidFlag: INVALID_RECORD,
        publication,
        rangeIsValid: createRecordRangeValidator(MARKER.stride, markerRecordFieldsAreValid),
        source,
        stride: MARKER.stride,
        summary: this.#summary
      })
    );
  }

  #commitPublication(source: Uint8Array, ranges: readonly RecordPublicationRange[]): void {
    const first = ranges[0];
    if (!first) return;
    if (ranges.length === 1) {
      this.#commitSingleRange(source, first);
      return;
    }
    const ownedBytes = this.#ensureMutableState();
    if (!ownedBytes) return;
    const boundsSource = this.#getBoundsSource(ownedBytes);
    for (const range of ranges) {
      this.#copyRecords(source, ownedBytes, range);
      this.#refreshCommittedFlags(boundsSource, range.start, range.count);
    }
    this.#bounds.updateRanges({ ...boundsSource, ranges, recordCount: this.capacity });
    this.#version += 1;
  }

  #copyRecords(source: Uint8Array, target: Uint8Array, range: RecordPublicationRange): void {
    const offset = range.start * MARKER.stride;
    const size = range.count * MARKER.stride;
    target.set(source.subarray(offset, offset + size), offset);
    this.#dirtyRanges.add(offset, size);
  }

  #refreshCommittedRecords(ownedBytes: Uint8Array, start: number, count: number): void {
    const recordCount = ownedBytes.byteLength / MARKER.stride;
    if (start === 0 && count === recordCount) {
      this.#revalidateAllRecords();
      return;
    }
    const source = this.#getBoundsSource(ownedBytes);
    if (count === 1) this.#summary.updateFlags(start, this.#scanRecordFlags(start, source));
    else this.#refreshCommittedFlags(source, start, count);
    this.#bounds.updateBlocks({
      ...source,
      count,
      recordCount,
      start
    });
  }

  #refreshCommittedFlags(source: MarkerBoundsSource, start: number, count: number): void {
    for (let index = start; index < start + count; index += 1) {
      this.#summary.updateFlagsBatched(index, this.#scanRecordFlags(index, source));
    }
  }

  getIssues(): ReadonlySet<MarkerInstanceIssue> {
    return this.#getStatus().issues;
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

  hasPartialFaceAlpha(count: number): boolean {
    return this.#getAlphaStatus(count).partialFace;
  }

  hasOpaqueFaceAlpha(count: number): boolean {
    return this.#getAlphaStatus(count).opaqueFace;
  }

  hasPartialOutlineAlpha(count: number): boolean {
    return this.#getAlphaStatus(count).partialOutline;
  }

  hasOpaqueOutlineAlpha(count: number): boolean {
    return this.#getAlphaStatus(count).opaqueOutline;
  }

  hasVisibleOutlineAlpha(count: number): boolean {
    return this.#getAlphaStatus(count).visibleOutline;
  }

  getBounds(count: number): MarkerBounds | null {
    const resolvedCount = Math.min(Math.max(0, count), this.capacity);
    if (this.#boundsStatus?.version === this.#version && this.#boundsStatus.count === resolvedCount) {
      return this.#boundsStatus.bounds;
    }
    const bytes = this.#ownedBytes;
    const bounds = bytes ? this.#bounds.getBounds(resolvedCount, this.#getBoundsSource(bytes)) : null;
    this.#boundsStatus = { bounds, count: resolvedCount, version: this.#version };
    return bounds;
  }

  #scanRecordFlags(index: number, source: MarkerBoundsSource, bounds?: MarkerBoundsIndex): number {
    const { bytes, floats, view } = source;
    const offset = index * MARKER.stride;
    const recordBounds = markerRecordIsVisible(bytes, offset) ? bounds : undefined;
    const invalid = floats
      ? validateAndNormalizeFloatRecord(floats, index * FLOATS_PER_RECORD, index, recordBounds)
      : validateAndNormalizeDataViewRecord(view, offset, index, recordBounds);
    return (invalid ? INVALID_RECORD : 0) | markerAlphaFlags(bytes, offset);
  }

  #validateAllRecords(): void {
    const bytes = this.#ownedBytes;
    if (!bytes) return;
    const source = this.#getBoundsSource(bytes);
    const count = bytes.byteLength / MARKER.stride;
    this.#bounds.reset(count);
    for (let index = 0; index < count; index += 1) {
      this.#summary.setInitialFlags(index, this.#scanRecordFlags(index, source, this.#bounds));
    }
    this.#summary.finishInitialFlags();
  }

  #revalidateAllRecords(): void {
    const bytes = this.#ownedBytes;
    if (!bytes) return;
    const source = this.#getBoundsSource(bytes);
    const count = bytes.byteLength / MARKER.stride;
    this.#bounds.reset(count);
    if (count === 1) {
      this.#summary.updateFlags(0, this.#scanRecordFlags(0, source, this.#bounds));
      return;
    }
    for (let index = 0; index < count; index += 1) {
      this.#summary.updateFlagsBatched(index, this.#scanRecordFlags(index, source, this.#bounds));
    }
  }

  #getStatus(): MarkerInstanceStatus {
    if (this.#status?.version === this.#version) return this.#status;
    const invalid = this.#summary.has(INVALID_RECORD, this.effectiveCount);
    const issues = new Set<MarkerInstanceIssue>(this.#structuralIssues);
    if (invalid) issues.add(LAYOUT_VALUE_INVALID);
    this.#status = {
      issues,
      ready: this.#structuralIssues.size === 0 && !invalid,
      version: this.#version
    };
    return this.#status;
  }

  #getAlphaStatus(count: number): MarkerAlphaStatus {
    if (this.#alphaStatus?.version === this.#version && this.#alphaStatus.count === count) return this.#alphaStatus;
    this.#alphaStatus = {
      count,
      opaqueFace: this.#summary.has(OPAQUE_FACE_ALPHA, count),
      opaqueOutline: this.#summary.has(OPAQUE_OUTLINE_ALPHA, count),
      partialFace: this.#summary.has(PARTIAL_FACE_ALPHA, count),
      partialOutline: this.#summary.has(PARTIAL_OUTLINE_ALPHA, count),
      version: this.#version,
      visibleOutline: this.#summary.has(VISIBLE_OUTLINE_ALPHA, count)
    };
    return this.#alphaStatus;
  }

  #ensureMutableState(): Uint8Array | null {
    const bytes = this.#storage.writable();
    if (this.#boundsShared) {
      this.#bounds = this.#bounds.clone();
      this.#boundsShared = false;
    }
    if (this.#summaryShared) {
      this.#summary = this.#summary.clone();
      this.#summaryShared = false;
    }
    return bytes;
  }

  #replaceSharedIndexes(): void {
    if (this.#boundsShared) this.#bounds = this.#bounds.clone();
    if (this.#summaryShared) this.#summary = this.#summary.clone();
    this.#boundsShared = false;
    this.#summaryShared = false;
  }

  #getBoundsSource(bytes: Uint8Array): MarkerBoundsSource {
    return { bytes, floats: this.#ownedFloats, view: this.#ownedView };
  }

  #resetValidation(): void {
    this.#alphaStatus = undefined;
    this.#boundsStatus = undefined;
    this.#dirtyRanges.clear();
    this.#status = undefined;
    this.#structuralIssues.clear();
  }
}

// eslint-disable-next-line max-params, max-statements -- @hotpath This bulk-validation loop reuses scalars to avoid per-record allocations.
function validateAndNormalizeFloatRecord(
  values: Float32Array,
  offset: number,
  index: number,
  bounds?: MarkerBoundsIndex
): boolean {
  const positionX = readInBounds(values, offset);
  const positionY = readInBounds(values, offset + 1);
  const positionZ = readInBounds(values, offset + 2);
  const orientationX = readInBounds(values, offset + 3);
  const orientationY = readInBounds(values, offset + 4);
  const orientationZ = readInBounds(values, offset + 5);
  const orientationW = readInBounds(values, offset + 6);
  const scaleX = readInBounds(values, offset + 7);
  const scaleY = readInBounds(values, offset + 8);
  const scaleZ = readInBounds(values, offset + 9);
  const fieldSum =
    positionX +
    positionY +
    positionZ +
    orientationX +
    orientationY +
    orientationZ +
    orientationW +
    scaleX +
    scaleY +
    scaleZ;
  const orientationLengthSquared =
    orientationX * orientationX +
    orientationY * orientationY +
    orientationZ * orientationZ +
    orientationW * orientationW;
  const invalid = !Number.isFinite(fieldSum) || orientationLengthSquared === 0;
  if (!invalid && orientationLengthSquared !== 1) {
    normalizeFloatQuaternion(values, offset + 3, orientationLengthSquared);
  }
  includeRecordBounds(
    bounds,
    index,
    positionX,
    positionY,
    positionZ,
    Math.max(Math.abs(scaleX), Math.abs(scaleY), Math.abs(scaleZ))
  );
  return invalid;
}

// eslint-disable-next-line max-params, max-statements -- @hotpath This bulk-validation loop reuses scalars to avoid per-record allocations.
function validateAndNormalizeDataViewRecord(
  values: DataView | null,
  offset: number,
  index: number,
  bounds?: MarkerBoundsIndex
): boolean {
  if (!values) return true;
  const positionX = values.getFloat32(offset + POSITION_OFFSET, true);
  const positionY = values.getFloat32(offset + POSITION_OFFSET + 4, true);
  const positionZ = values.getFloat32(offset + POSITION_OFFSET + 8, true);
  const orientationX = values.getFloat32(offset + ORIENTATION_OFFSET, true);
  const orientationY = values.getFloat32(offset + ORIENTATION_OFFSET + 4, true);
  const orientationZ = values.getFloat32(offset + ORIENTATION_OFFSET + 8, true);
  const orientationW = values.getFloat32(offset + ORIENTATION_OFFSET + 12, true);
  const scaleX = values.getFloat32(offset + SCALE_OFFSET, true);
  const scaleY = values.getFloat32(offset + SCALE_OFFSET + 4, true);
  const scaleZ = values.getFloat32(offset + SCALE_OFFSET + 8, true);
  const fieldSum =
    positionX +
    positionY +
    positionZ +
    orientationX +
    orientationY +
    orientationZ +
    orientationW +
    scaleX +
    scaleY +
    scaleZ;
  const orientationLengthSquared =
    orientationX * orientationX +
    orientationY * orientationY +
    orientationZ * orientationZ +
    orientationW * orientationW;
  const invalid = !Number.isFinite(fieldSum) || orientationLengthSquared === 0;
  if (!invalid && orientationLengthSquared !== 1) {
    normalizeDataViewQuaternion(values, offset + ORIENTATION_OFFSET, orientationLengthSquared);
  }
  includeRecordBounds(
    bounds,
    index,
    positionX,
    positionY,
    positionZ,
    Math.max(Math.abs(scaleX), Math.abs(scaleY), Math.abs(scaleZ))
  );
  return invalid;
}

function markerRecordFieldsAreValid(values: DataView, offset: number): boolean {
  const positionX = values.getFloat32(offset + POSITION_OFFSET, true);
  const positionY = values.getFloat32(offset + POSITION_OFFSET + 4, true);
  const positionZ = values.getFloat32(offset + POSITION_OFFSET + 8, true);
  const orientationX = values.getFloat32(offset + ORIENTATION_OFFSET, true);
  const orientationY = values.getFloat32(offset + ORIENTATION_OFFSET + 4, true);
  const orientationZ = values.getFloat32(offset + ORIENTATION_OFFSET + 8, true);
  const orientationW = values.getFloat32(offset + ORIENTATION_OFFSET + 12, true);
  const scaleX = values.getFloat32(offset + SCALE_OFFSET, true);
  const scaleY = values.getFloat32(offset + SCALE_OFFSET + 4, true);
  const scaleZ = values.getFloat32(offset + SCALE_OFFSET + 8, true);
  const fieldSum =
    positionX +
    positionY +
    positionZ +
    orientationX +
    orientationY +
    orientationZ +
    orientationW +
    scaleX +
    scaleY +
    scaleZ;
  const orientationLengthSquared =
    orientationX * orientationX +
    orientationY * orientationY +
    orientationZ * orientationZ +
    orientationW * orientationW;
  return Number.isFinite(fieldSum) && orientationLengthSquared !== 0;
}

// eslint-disable-next-line max-params -- @hotpath This bulk-validation loop passes scalars to avoid allocating one tuple per marker record.
function includeRecordBounds(
  bounds: MarkerBoundsIndex | undefined,
  index: number,
  positionX: number,
  positionY: number,
  positionZ: number,
  largestScale: number
): void {
  if (!bounds) return;
  if (Number.isFinite(positionX + positionY + positionZ + largestScale)) {
    bounds.includeRecordValues(index, positionX, positionY, positionZ, largestScale);
  }
}

function normalizeFloatQuaternion(values: Float32Array, offset: number, lengthSquared: number): void {
  const inverseLength = 1 / Math.sqrt(lengthSquared);
  values[offset] = readInBounds(values, offset) * inverseLength;
  values[offset + 1] = readInBounds(values, offset + 1) * inverseLength;
  values[offset + 2] = readInBounds(values, offset + 2) * inverseLength;
  values[offset + 3] = readInBounds(values, offset + 3) * inverseLength;
}

function normalizeDataViewQuaternion(values: DataView, offset: number, lengthSquared: number): void {
  const inverseLength = 1 / Math.sqrt(lengthSquared);
  values.setFloat32(offset, values.getFloat32(offset, true) * inverseLength, true);
  values.setFloat32(offset + 4, values.getFloat32(offset + 4, true) * inverseLength, true);
  values.setFloat32(offset + 8, values.getFloat32(offset + 8, true) * inverseLength, true);
  values.setFloat32(offset + 12, values.getFloat32(offset + 12, true) * inverseLength, true);
}

function markerAlphaFlags(bytes: Uint8Array, offset: number): number {
  const faceAlpha = readInBounds(bytes, offset + FACE_ALPHA_OFFSET);
  const outlineAlpha = readInBounds(bytes, offset + OUTLINE_ALPHA_OFFSET);
  return (
    (faceAlpha > 0 && faceAlpha < 255 ? PARTIAL_FACE_ALPHA : 0) |
    (outlineAlpha > 0 && outlineAlpha < 255 ? PARTIAL_OUTLINE_ALPHA : 0) |
    (outlineAlpha > 0 ? VISIBLE_OUTLINE_ALPHA : 0) |
    (faceAlpha === 255 ? OPAQUE_FACE_ALPHA : 0) |
    (outlineAlpha === 255 ? OPAQUE_OUTLINE_ALPHA : 0)
  );
}

function markerRecordIsVisible(bytes: Uint8Array, offset: number): boolean {
  return readInBounds(bytes, offset + FACE_ALPHA_OFFSET) > 0 || readInBounds(bytes, offset + OUTLINE_ALPHA_OFFSET) > 0;
}
