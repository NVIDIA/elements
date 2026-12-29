// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor, writePackedColor } from '../../color/color.js';
import type { SceneColor, RGBA } from '../../color/types.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { writeMarker } from '../../records/layouts/codecs.js';
import {
  assertFinite,
  type MutableQuaternion,
  type MutableVector3,
  type RecordBufferOptions,
  type RecordHandleOptions
} from '../../records/packed-record-buffer.js';
import type { ExternalMarkerSource } from '../../records/packed-record-source.js';
import {
  createMarkerOrientationView,
  createMarkerVectorView,
  MARKER_ORIENTATION_OFFSET,
  MARKER_OUTLINE_COLOR_OFFSET,
  MARKER_POSITION_OFFSET,
  MARKER_SCALE_OFFSET,
  type MarkerIdentity,
  MarkerRecord,
  OutlinedMarkerRecord,
  PackedMarkerBuffer,
  writeMarkerQuaternion
} from './record-format.js';

interface CenteredPrimitiveInit {
  readonly color?: SceneColor;
  readonly featureId?: number;
  readonly orientation?: Readonly<Quaternion>;
  readonly position?: Readonly<Vec3>;
  readonly size?: Readonly<Vec3>;
}

interface CenteredPrimitive extends MarkerIdentity {
  readonly orientation: MutableQuaternion;
  readonly position: MutableVector3;
  readonly size: MutableVector3;
}

export interface CubeInit extends CenteredPrimitiveInit {
  readonly outlineColor?: SceneColor;
}

export interface Cube extends CenteredPrimitive {
  get outlineColor(): RGBA;
  set outlineColor(value: SceneColor);
}

export interface ArrowInit {
  readonly color?: SceneColor;
  readonly featureId?: number;
  readonly origin?: Readonly<Vec3>;
  readonly shaftDiameter?: number;
  readonly vector?: Readonly<Vec3>;
}

export interface Arrow extends MarkerIdentity {
  readonly origin: MutableVector3;
  readonly vector: MutableVector3;
  get shaftDiameter(): number;
  set shaftDiameter(value: number);
}

export type ArrowSource = ArrowBuffer | ExternalMarkerSource;
export type ConeSource = ConeBuffer | ExternalMarkerSource;
export type CubeSource = CubeBuffer | ExternalMarkerSource;
export type CylinderSource = CylinderBuffer | ExternalMarkerSource;
export type PyramidSource = PyramidBuffer | ExternalMarkerSource;
export type SphereSource = SphereBuffer | ExternalMarkerSource;

export type ConeInit = CenteredPrimitiveInit;
export type Cone = CenteredPrimitive;
export type CylinderInit = CenteredPrimitiveInit;
export type Cylinder = CenteredPrimitive;
export type PyramidInit = CenteredPrimitiveInit;
export type Pyramid = CenteredPrimitive;
export type SphereInit = CenteredPrimitiveInit;
export type Sphere = CenteredPrimitive;

/** Fixed-capacity semantic arrow records packed into the marker layout. */
export class ArrowBuffer extends PackedMarkerBuffer<ArrowInit, Arrow> {
  constructor(options: RecordBufferOptions<ArrowInit>) {
    super(options, {
      defaultInit: () => ({}),
      handle: ArrowRecord,
      kind: 'arrow',
      writeRecord: writeArrowRecord
    });
  }
}

/** Fixed-capacity semantic cube records packed into the marker layout. */
export class CubeBuffer extends PackedMarkerBuffer<CubeInit, Cube> {
  constructor(options: RecordBufferOptions<CubeInit>) {
    super(options, {
      defaultInit: () => ({}),
      handle: CubeRecord,
      kind: 'cube',
      writeRecord: writeCubeRecord
    });
  }
}

/** Fixed-capacity semantic cone records packed into the marker layout. */
export class ConeBuffer extends PackedMarkerBuffer<ConeInit, Cone> {
  constructor(options: RecordBufferOptions<ConeInit>) {
    super(options, { ...CENTERED_RECORD, kind: 'cone' });
  }
}

/** Fixed-capacity semantic cylinder records packed into the marker layout. */
export class CylinderBuffer extends PackedMarkerBuffer<CylinderInit, Cylinder> {
  constructor(options: RecordBufferOptions<CylinderInit>) {
    super(options, { ...CENTERED_RECORD, kind: 'cylinder' });
  }
}

/** Fixed-capacity semantic pyramid records packed into the marker layout. */
export class PyramidBuffer extends PackedMarkerBuffer<PyramidInit, Pyramid> {
  constructor(options: RecordBufferOptions<PyramidInit>) {
    super(options, { ...CENTERED_RECORD, kind: 'pyramid' });
  }
}

/** Fixed-capacity semantic sphere records packed into the marker layout. */
export class SphereBuffer extends PackedMarkerBuffer<SphereInit, Sphere> {
  constructor(options: RecordBufferOptions<SphereInit>) {
    super(options, { ...CENTERED_RECORD, kind: 'sphere' });
  }
}

class CenteredRecord extends MarkerRecord implements CenteredPrimitive {
  readonly orientation: MutableQuaternion;
  readonly position: MutableVector3;
  readonly size: MutableVector3;

  constructor(options: RecordHandleOptions) {
    super(options);
    this.position = createMarkerVectorView(options, MARKER_POSITION_OFFSET);
    this.orientation = createMarkerOrientationView(options);
    this.size = createMarkerVectorView(options, MARKER_SCALE_OFFSET, assertDimensions);
  }
}

const CENTERED_RECORD = {
  defaultInit: () => ({}),
  handle: CenteredRecord,
  writeRecord: writeCenteredRecord
};

class CubeRecord extends OutlinedMarkerRecord implements Cube {
  readonly orientation: MutableQuaternion;
  readonly position: MutableVector3;
  readonly size: MutableVector3;

  constructor(options: RecordHandleOptions) {
    super(options);
    this.position = createMarkerVectorView(options, MARKER_POSITION_OFFSET);
    this.orientation = createMarkerOrientationView(options);
    this.size = createMarkerVectorView(options, MARKER_SCALE_OFFSET, assertDimensions);
  }
}

class ArrowRecord extends MarkerRecord implements Arrow {
  readonly origin: MutableVector3;
  readonly vector: MutableVector3;
  readonly #record: RecordHandleOptions;

  constructor(options: RecordHandleOptions) {
    super(options);
    this.#record = options;
    this.origin = createMarkerVectorView(options, MARKER_POSITION_OFFSET);
    this.vector = new ArrowVectorView(options);
  }

  get shaftDiameter(): number {
    return this.#record.view.getFloat32(this.#record.index * MARKER.stride + MARKER_SCALE_OFFSET, true);
  }

  set shaftDiameter(value: number) {
    assertNonnegative(value, 'Arrow shaft diameter');
    const offset = this.#record.index * MARKER.stride + MARKER_SCALE_OFFSET;
    this.#record.view.setFloat32(offset, value, true);
    this.#record.view.setFloat32(offset + 4, value, true);
    this.#record.notifyMutation();
  }
}

class ArrowVectorView implements MutableVector3 {
  readonly #record: RecordHandleOptions;

  constructor(options: RecordHandleOptions) {
    this.#record = options;
  }

  get x(): number {
    return this.toArray()[0];
  }
  set x(value: number) {
    const [, y, z] = this.toArray();
    this.set(value, y, z);
  }
  get y(): number {
    return this.toArray()[1];
  }
  set y(value: number) {
    const [x, , z] = this.toArray();
    this.set(x, value, z);
  }
  get z(): number {
    return this.toArray()[2];
  }
  set z(value: number) {
    const [x, y] = this.toArray();
    this.set(x, y, value);
  }
  set(x: number, y: number, z: number): this {
    writeArrowDirection(this.#record.view, this.#record.index * MARKER.stride, [x, y, z]);
    this.#record.notifyMutation();
    return this;
  }
  toArray(): Vec3 {
    return readArrowVector(this.#record.view, this.#record.index * MARKER.stride);
  }
}

function writeCenteredRecord(bytes: Uint8Array, index: number, init: CenteredPrimitiveInit): void {
  assertRecord(init);
  const position = copyVec3(init.position ?? [0, 0, 0]);
  const orientation = normalizeQuaternion(copyQuaternion(init.orientation ?? [0, 0, 0, 1]));
  const size = copyVec3(init.size ?? [1, 1, 1]);
  position.forEach(assertFinite);
  assertDimensions(size);
  writeMarker(bytes, index, {
    color: resolveSceneColor(init.color ?? [1, 1, 1, 1]),
    orientation,
    position,
    scale: size
  });
}

function writeCubeRecord(bytes: Uint8Array, index: number, init: CubeInit): void {
  writeCenteredRecord(bytes, index, init);
  const outline = init.outlineColor ?? null;
  if (outline === null) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  writePackedColor(view, index * MARKER.stride + MARKER_OUTLINE_COLOR_OFFSET, outline);
}

function writeArrowRecord(bytes: Uint8Array, index: number, init: ArrowInit): void {
  assertRecord(init);
  const origin = copyVec3(init.origin ?? [0, 0, 0]);
  const vector = copyVec3(init.vector ?? [0, 0, 1]);
  const shaftDiameter = init.shaftDiameter ?? 1;
  origin.forEach(assertFinite);
  vector.forEach(assertFinite);
  assertNonnegative(shaftDiameter, 'Arrow shaft diameter');
  const length = Math.hypot(...vector);
  writeMarker(bytes, index, {
    color: resolveSceneColor(init.color ?? [1, 1, 1, 1]),
    orientation: arrowOrientation(vector, length),
    position: origin,
    scale: [shaftDiameter, shaftDiameter, length]
  });
}

function writeArrowDirection(view: DataView, recordOffset: number, vector: Readonly<Vec3>): void {
  vector.forEach(assertFinite);
  const length = Math.hypot(...vector);
  writeMarkerQuaternion(view, recordOffset + MARKER_ORIENTATION_OFFSET, arrowOrientation(vector, length));
  view.setFloat32(recordOffset + MARKER_SCALE_OFFSET + 8, length, true);
}

function arrowOrientation(vector: Readonly<Vec3>, length: number): Quaternion {
  if (length === 0) return [0, 0, 0, 1];
  const x = vector[0] / length;
  const y = vector[1] / length;
  const z = vector[2] / length;
  if (x === 0 && y === 0 && z === 1) return [0, 0, 0, 1];
  return z === -1 ? [1, 0, 0, 0] : normalizeQuaternion([y === 0 ? 0 : -y, x === 0 ? 0 : x, 0, 1 + z]);
}

function readArrowVector(view: DataView, recordOffset: number): Vec3 {
  const x = view.getFloat32(recordOffset + MARKER_ORIENTATION_OFFSET, true);
  const y = view.getFloat32(recordOffset + MARKER_ORIENTATION_OFFSET + 4, true);
  const z = view.getFloat32(recordOffset + MARKER_ORIENTATION_OFFSET + 8, true);
  const w = view.getFloat32(recordOffset + MARKER_ORIENTATION_OFFSET + 12, true);
  const length = view.getFloat32(recordOffset + MARKER_SCALE_OFFSET + 8, true);
  return [2 * (x * z + w * y) * length, 2 * (y * z - w * x) * length, (1 - 2 * (x * x + y * y)) * length];
}

function assertDimensions(value: Readonly<Vec3>): void {
  value.forEach(component => assertNonnegative(component, 'Primitive dimensions'));
}

function assertNonnegative(value: number, label: string): void {
  assertFinite(value);
  if (value < 0) throw new RangeError(`${label} must be nonnegative.`);
}

function assertRecord(value: unknown): asserts value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError('Scene records must be objects.');
  }
}

function copyVec3(value: Readonly<Vec3>): Vec3 {
  if (!hasComponentCount(value, 3)) throw new RangeError('Vector values must contain three components.');
  return [value[0], value[1], value[2]];
}

function copyQuaternion(value: Readonly<Quaternion>): Quaternion {
  if (!hasComponentCount(value, 4)) {
    throw new RangeError('Orientations must contain four components.');
  }
  return [value[0], value[1], value[2], value[3]];
}

function hasComponentCount(value: unknown, count: number): boolean {
  return Array.isArray(value) && value.length === count;
}
