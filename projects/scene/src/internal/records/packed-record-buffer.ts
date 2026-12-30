// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneColor } from '../color/types.js';
import {
  assertSceneFeatureId,
  getSceneFeatureId,
  getSceneFeatureIds,
  registerSceneFeatureIdSource,
  type SceneFeatureIds,
  setSceneFeatureId,
  setSceneFeatureIds
} from '../interaction/feature-ids.js';
import type { Quaternion, Vec3 } from '../math/types.js';
import type * as sources from './packed-record-source.js';
import { isRecordCount, PACKED_RECORD_SOURCE, PACKED_RECORD_STATE } from './packed-record-source.js';

/**
 * Fixed-capacity allocation, initial records, or both. Capacity defaults to records.length
 * and must be a nonnegative integer at least as large as the seeded count. Construction
 * validates and packs every record; unused capacity remains initialized but inactive.
 */
export type RecordBufferOptions<Init> =
  | {
      readonly capacity: number;
      readonly records?: readonly Init[];
    }
  | {
      readonly capacity?: undefined;
      readonly records: readonly Init[];
    };

export class ColorRecord<Color extends SceneColor> {
  readonly index: number;
  readonly #record: RecordHandleOptions;
  readonly #color: ColorField<Color>;
  readonly #offset: number;

  constructor(record: RecordHandleOptions, color: ColorField<Color>) {
    this.index = record.index;
    this.#record = record;
    this.#color = color;
    this.#offset = record.offset + color.offset;
  }

  get color(): Color {
    return this.#color.read(this.#record.view, this.#offset);
  }

  set color(value: SceneColor) {
    this.#color.write(this.#record.view, this.#offset, value);
    this.#record.notifyMutation();
  }
}

/** Slot identity shared by point, label, and marker handles. */
export class FeatureRecord<Color extends SceneColor> extends ColorRecord<Color> {
  readonly #source: object;

  constructor(record: RecordHandleOptions, color: ColorField<Color>) {
    super(record, color);
    this.#source = record.featureIdSource;
  }

  get featureId(): number | undefined {
    return getSceneFeatureId(this.#source, this.index);
  }

  set featureId(value: number | undefined) {
    setSceneFeatureId(this.#source, this.index, value);
  }
}

interface ColorField<Color> {
  readonly offset: number;
  read(view: DataView, offset: number): Color;
  write(view: DataView, offset: number, value: SceneColor): void;
}

interface ResolvedRecordBufferOptions<Init> {
  readonly capacity: number;
  readonly records: readonly Init[];
}

export interface MutableVector3 {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): this;
  toArray(): Vec3;
}

export interface MutableQuaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  set(x: number, y: number, z: number, w: number): this;
  toArray(): Quaternion;
}

export const CAN_DEFER_PACKED_RECORDS = Symbol('can-defer-packed-records');
export const DEFER_PACKED_RECORDS = Symbol('defer-packed-records');
export const PRESERVE_DEFERRED_RECORD_TAIL = Symbol('preserve-deferred-record-tail');
export type WriteDeferredRecords = (bytes: Uint8Array, range: sources.RecordPublicationRange) => void;

interface DeferredRecords {
  count: number;
  readonly write: WriteDeferredRecords;
}

export interface RecordHandleOptions {
  readonly featureIdSource: object;
  readonly offset: number;
  readonly index: number;
  readonly notifyMutation: () => void;
  readonly view: DataView;
}

export interface RecordFormat<Kind, Init, Handle> {
  readonly kind: Kind;
  readonly stride: number;
  readonly createHandle: (options: RecordHandleOptions) => Handle;
  readonly defaultInit: () => Init;
  readonly initialize?: (view: DataView, bytes: Uint8Array, capacity: number) => void;
  readonly readFeatureId?: (init: Init) => number | undefined;
  readonly writeRecord: (view: DataView, offset: number, init: Init) => void;
}

/**
 * Fixed-capacity packed storage shared by primitive, vertex, and label buffers.
 * Construct with capacity, initial records, or both; omitted capacity uses records.length.
 * Construction validates and packs every initial record before returning. Zero capacity
 * is valid but cannot grow. Unused capacity stays initialized and inactive; count selects
 * the contiguous active prefix. Empty sources remain valid for scene readiness and skip
 * GPU allocation and uploads without blocking populated layers.
 *
 * set() replaces a record or appends at count; add() appends and returns a stable handle;
 * at() returns a handle for an active slot. Handles identify storage slots rather than
 * entities, and writing an inactive slot never reactivates it. setCount() changes the
 * active prefix without resizing or publishing; regrowth requires valid initialized records.
 * Publish separately on each consuming layer to capture mutations.
 *
 * Record APIs advance version, allowing consumers to reuse a prepared generation.
 * mutableBytes exposes the canonical layout's field offsets, stride, and little-endian
 * values. Access permanently disables prepared-source caching because later direct writes
 * cannot advance version. Prefer record APIs when consumers share infrequently changing data.
 */
export class PackedRecordBuffer<
  Kind extends sources.PackedRecordKind,
  Init,
  RecordHandle
> implements sources.VersionedPackedRecordSource<Kind> {
  /** Fixed nonnegative record capacity, at least the initial record count. Zero is valid but cannot grow. */
  readonly capacity: number;
  readonly [PACKED_RECORD_SOURCE]: Kind;

  readonly #bytes: Uint8Array;
  #mutableStateEscaped = false;
  #cacheable = true;
  #deferredRecords?: DeferredRecords;
  #count = 0;
  readonly #format: RecordFormat<Kind, Init, RecordHandle>;
  readonly #handles = new Map<number, RecordHandle>();
  readonly #view: DataView;
  #version = 0;

  protected constructor(options: RecordBufferOptions<Init>, format: RecordFormat<Kind, Init, RecordHandle>) {
    const { capacity, records } = resolveRecordBufferOptions(options, format.stride);
    this.capacity = capacity;
    this.#format = format;
    this.#bytes = new Uint8Array(capacity * format.stride);
    this.#view = new DataView(this.#bytes.buffer);
    this[PACKED_RECORD_SOURCE] = format.kind;
    if (capacity) {
      // Encode the canonical default once, then double the initialized prefix on each copy.
      if (format.initialize) format.initialize(this.#view, this.#bytes, capacity);
      else format.writeRecord(this.#view, 0, format.defaultInit());
      for (let size = format.stride; size < this.#bytes.length; size *= 2) this.#bytes.copyWithin(size, 0, size);
    }
    registerSceneFeatureIdSource(this, capacity);
    records.forEach((record, index) => this.#write(index, record));
    this.#count = records.length;
  }

  /**
   * Complete mutable canonical byte allocation in the exported layout's little-endian
   * encoding. Access permanently disables prepared-source caching: later direct writes
   * cannot advance version. Prefer record APIs for consumers sharing unchanged generations.
   * Byte edits require publication on each consuming layer and do not change count.
   */
  get mutableBytes(): Uint8Array {
    this.#materialize();
    this.#mutableStateEscaped = true;
    this.#cacheable = false;
    return this.#bytes;
  }

  /** Number of records in the active contiguous prefix. */
  get count(): number {
    return this.#count;
  }

  /** Monotonically increasing mutation version used by Scene's prepared-source cache. */
  get version(): number {
    return this.#version;
  }

  /** Stable application identities for this source's logical pick targets. */
  get featureIds(): SceneFeatureIds | null {
    return getSceneFeatureIds(this);
  }

  set featureIds(value: SceneFeatureIds | null) {
    setSceneFeatureIds(this, value);
  }

  /** Appends a record and returns its stable mutable handle. */
  add(init: Init = this.#format.defaultInit()): RecordHandle {
    const index = this.#count;
    this.set(index, init);
    return this.at(index);
  }

  /**
   * Returns a stable mutable handle for an active storage slot. Handles identify slots,
   * not application entities; later slot reuse changes the represented record. A retained
   * handle can write an inactive slot without reactivating it. Throws for inactive indices.
   */
  at(index: number): RecordHandle {
    this.#assertActiveIndex(index);
    const existing = this.#handles.get(index);
    if (existing) return existing;
    this.#materialize();
    const handle = this.#format.createHandle({
      view: this.#view,
      index,
      offset: index * this.#format.stride,
      notifyMutation: this.#notifyMutation,
      featureIdSource: this
    });
    this.#handles.set(index, handle);
    return handle;
  }

  /** Writes an active record or appends at count without allocating a handle. */
  set(index: number, init: Init): this {
    if (!isRecordCount(index, this.#count) || index >= this.capacity) {
      throw new RangeError('Record index must address an active record or append at the current count.');
    }
    this.#write(index, init);
    if (index === this.#count) this.#count++;
    this.#version += 1;
    return this;
  }

  /**
   * Changes the active prefix without resizing or publishing. Regrowth requires valid
   * initialized records in exposed slots. Each consuming layer must publish separately;
   * a count-only reduction can publish with count: 0 to avoid uploading unchanged bytes.
   */
  setCount(count: number): this {
    if (!isRecordCount(count, this.capacity)) {
      throw new RangeError('Record count must be a nonnegative integer within capacity.');
    }
    if (count !== this.#count) {
      this.#count = count;
      this.#version += 1;
    }
    return this;
  }

  /** A replacement of the active prefix can stay in its captured layout until packed access. */
  [DEFER_PACKED_RECORDS](capture: () => WriteDeferredRecords | undefined): boolean {
    // Bulk producer writes bypass the per-record version counter, even on the packed path.
    this.#cacheable = false;
    if (!this[CAN_DEFER_PACKED_RECORDS]) return false;
    const write = capture();
    if (!write) return false;
    this[PRESERVE_DEFERRED_RECORD_TAIL]();
    this.#deferredRecords = { count: this.#count, write };
    return true;
  }

  get [CAN_DEFER_PACKED_RECORDS](): boolean {
    // Existing handles and byte views must see edits without another call to the buffer.
    return !this.#mutableStateEscaped && this.#handles.size === 0 && this.#count > 0;
  }

  /** Keep deferred records that the next active-prefix replacement would leave inactive. */
  [PRESERVE_DEFERRED_RECORD_TAIL](): void {
    const deferred = this.#deferredRecords;
    if (!deferred || deferred.count <= this.#count) return;
    deferred.write(this.#bytes, { start: this.#count, count: deferred.count - this.#count });
    deferred.count = this.#count;
  }

  #materialize(): void {
    const deferred = this.#deferredRecords;
    if (!deferred) return;
    deferred.write(this.#bytes, { start: 0, count: deferred.count });
    this.#deferredRecords = undefined;
  }

  [PACKED_RECORD_STATE](): sources.PackedRecordState {
    this.#materialize();
    return { bytes: this.#bytes, cacheable: this.#cacheable, version: this.#version };
  }

  readonly #notifyMutation = (): void => {
    this.#version += 1;
  };

  #write(index: number, init: Init): void {
    const featureId = this.#format.readFeatureId?.(init);
    if (featureId !== undefined) assertSceneFeatureId(featureId);
    this.#materialize();
    this.#format.writeRecord(this.#view, index * this.#format.stride, init);
    if (this.#format.readFeatureId) setSceneFeatureId(this, index, featureId);
  }

  #assertActiveIndex(index: number): void {
    if (!isRecordCount(index, this.#count - 1)) {
      throw new RangeError('Record index must identify an active record.');
    }
  }
}

export function resolveRecordBufferOptions<Init>(
  options: RecordBufferOptions<Init>,
  stride: number
): ResolvedRecordBufferOptions<Init> {
  const input: unknown = options;
  if (typeof input !== 'object' || input === null) {
    throw new TypeError('Record buffer options must be an object.');
  }
  const { records: initialRecords = [] } = options;
  if (!Array.isArray(initialRecords)) throw new TypeError('Record buffer records must be an array.');
  const { capacity = initialRecords.length } = options;
  if (!validRecordCapacity(capacity, stride)) {
    throw new RangeError('Record capacity must be a nonnegative integer with a safe byte length.');
  }
  if (capacity < initialRecords.length) {
    throw new RangeError('Record capacity must be at least the number of initial records.');
  }
  return { capacity, records: initialRecords };
}

function validRecordCapacity(value: unknown, stride: number): value is number {
  return isRecordCount(value) && Number.isSafeInteger(value * stride);
}

export function copyVec3(value: Readonly<Vec3>): Vec3 {
  return [value[0], value[1], value[2]];
}

export type RecordView = Pick<RecordHandleOptions, 'view' | 'offset' | 'notifyMutation'>;

export class MutableVector3View implements MutableVector3 {
  readonly #record: RecordView;
  readonly #offset: number;
  readonly #validate?: (value: Readonly<Vec3>) => void;

  constructor(record: RecordView, field: number, validate?: (value: Readonly<Vec3>) => void) {
    this.#record = record;
    this.#offset = record.offset + field;
    this.#validate = validate;
  }

  get x(): number {
    return this.#record.view.getFloat32(this.#offset, true);
  }

  set x(value: number) {
    this.#setComponent(0, value);
  }

  get y(): number {
    return this.#record.view.getFloat32(this.#offset + 4, true);
  }

  set y(value: number) {
    this.#setComponent(1, value);
  }

  get z(): number {
    return this.#record.view.getFloat32(this.#offset + 8, true);
  }

  set z(value: number) {
    this.#setComponent(2, value);
  }

  set(x: number, y: number, z: number): this {
    const next: Vec3 = [x, y, z];
    next.forEach(assertFinite);
    this.#validate?.(next);
    next.forEach((value, index) => this.#record.view.setFloat32(this.#offset + index * 4, value, true));
    this.#record.notifyMutation();
    return this;
  }

  toArray(): Vec3 {
    return [this.x, this.y, this.z];
  }

  #setComponent(component: number, value: number): void {
    assertFinite(value);
    if (this.#validate) {
      const next = this.toArray();
      next[component] = value;
      this.#validate(next);
    }
    this.#record.view.setFloat32(this.#offset + component * 4, value, true);
    this.#record.notifyMutation();
  }
}

export function assertFinite(value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError('Record values must be finite.');
  }
}
