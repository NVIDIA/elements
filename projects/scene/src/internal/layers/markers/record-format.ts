// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { writePackedColor } from '../../color/color.js';
import { readRGBA8 } from '../../color/rgba8.js';
import type { RGBA, SceneColor } from '../../color/types.js';
import { getSceneFeatureId, setSceneFeatureId } from '../../interaction/feature-ids.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getFieldOffset } from '../../records/layouts/define-layout.js';
import type * as records from '../../records/packed-record-buffer.js';
import { MutableVector3View, PackedRecordBuffer } from '../../records/packed-record-buffer.js';
import { registerSemanticMarkerSource, type SemanticMarkerKind } from './semantic-brand.js';

export const MARKER_POSITION_OFFSET = getFieldOffset(MARKER, 'position');
export const MARKER_ORIENTATION_OFFSET = getFieldOffset(MARKER, 'orientation');
export const MARKER_SCALE_OFFSET = getFieldOffset(MARKER, 'scale');
export const MARKER_OUTLINE_COLOR_OFFSET = getFieldOffset(MARKER, 'outline-color');
const COLOR_OFFSET = getFieldOffset(MARKER, 'color');

interface MarkerIdentityInit {
  readonly featureId?: number;
}

interface MarkerBufferConfig<Init, Handle> {
  readonly handle: new (options: records.RecordHandleOptions) => Handle;
  readonly kind: SemanticMarkerKind;
  readonly defaultInit: () => Init;
  readonly writeRecord: (bytes: Uint8Array, index: number, init: Init) => void;
}

/** Packed storage and semantic branding shared by all marker buffers. */
export class PackedMarkerBuffer<Init extends MarkerIdentityInit, Handle> extends PackedRecordBuffer<
  'marker',
  Init,
  Handle
> {
  protected constructor(options: records.RecordBufferOptions<Init>, config: MarkerBufferConfig<Init, Handle>) {
    super({
      buffer: options,
      createHandle: handleOptions => new config.handle(handleOptions),
      defaultInit: config.defaultInit,
      initialize: initializeMarkerRecords,
      kind: 'marker',
      readFeatureId: init => init.featureId,
      stride: MARKER.stride,
      writeRecord: config.writeRecord
    });
    registerSemanticMarkerSource(this, config.kind);
  }
}

export interface MarkerIdentity {
  readonly index: number;
  get color(): RGBA;
  set color(value: SceneColor);
  get featureId(): number | undefined;
  set featureId(value: number | undefined);
}

/** Mutable color and application identity of one packed marker slot. */
export class MarkerRecord implements MarkerIdentity {
  readonly index: number;
  readonly #record: records.RecordHandleOptions;

  constructor(record: records.RecordHandleOptions) {
    this.index = record.index;
    this.#record = record;
  }

  get color(): RGBA {
    return readRGBA8(this.#record.view, this.#record.index * MARKER.stride + COLOR_OFFSET);
  }

  set color(value: SceneColor) {
    writePackedColor(this.#record.view, this.#record.index * MARKER.stride + COLOR_OFFSET, value);
    this.#record.notifyMutation();
  }

  get featureId(): number | undefined {
    return getSceneFeatureId(this.#record.featureIdSource, this.index);
  }

  set featureId(value: number | undefined) {
    setSceneFeatureId(this.#record.featureIdSource, this.index, value);
  }
}

export class OutlinedMarkerRecord extends MarkerRecord {
  readonly #record: records.RecordHandleOptions;

  constructor(record: records.RecordHandleOptions) {
    super(record);
    this.#record = record;
  }

  get outlineColor(): RGBA {
    return readRGBA8(this.#record.view, this.#record.index * MARKER.stride + MARKER_OUTLINE_COLOR_OFFSET);
  }

  set outlineColor(value: SceneColor) {
    writePackedColor(this.#record.view, this.#record.index * MARKER.stride + MARKER_OUTLINE_COLOR_OFFSET, value);
    this.#record.notifyMutation();
  }
}

export function createMarkerVectorView(
  { view, index, notifyMutation }: records.RecordHandleOptions,
  fieldOffset: number,
  validate?: (value: Readonly<Vec3>) => void
): records.MutableVector3 {
  return new MutableVector3View(view, index * MARKER.stride + fieldOffset, { notifyMutation, validate });
}

export function createMarkerOrientationView({
  view,
  index,
  notifyMutation
}: records.RecordHandleOptions): records.MutableQuaternion {
  return new MarkerQuaternionView(view, index * MARKER.stride + MARKER_ORIENTATION_OFFSET, notifyMutation);
}

export class MarkerQuaternionView implements records.MutableQuaternion {
  readonly #notifyMutation: () => void;
  readonly #offset: number;
  readonly #view: DataView;

  constructor(view: DataView, offset: number, notifyMutation: () => void) {
    this.#view = view;
    this.#offset = offset;
    this.#notifyMutation = notifyMutation;
  }

  get x(): number {
    return this.#view.getFloat32(this.#offset, true);
  }

  get y(): number {
    return this.#view.getFloat32(this.#offset + 4, true);
  }

  get z(): number {
    return this.#view.getFloat32(this.#offset + 8, true);
  }

  get w(): number {
    return this.#view.getFloat32(this.#offset + 12, true);
  }

  set(...components: Quaternion): this {
    writeMarkerQuaternion(this.#view, this.#offset, components);
    this.#notifyMutation();
    return this;
  }

  toArray(): Quaternion {
    return [this.x, this.y, this.z, this.w];
  }
}

export function initializeMarkerRecords(view: DataView, bytes: Uint8Array, capacity: number): void {
  for (let index = 0; index < capacity; index += 1) {
    const offset = index * MARKER.stride;
    view.setFloat32(offset + MARKER_ORIENTATION_OFFSET + 12, 1, true);
    view.setFloat32(offset + MARKER_SCALE_OFFSET, 1, true);
    view.setFloat32(offset + MARKER_SCALE_OFFSET + 4, 1, true);
    view.setFloat32(offset + MARKER_SCALE_OFFSET + 8, 1, true);
    bytes.fill(255, offset + COLOR_OFFSET, offset + COLOR_OFFSET + 4);
  }
}

export function writeMarkerQuaternion(view: DataView, offset: number, value: Readonly<Quaternion>): void {
  normalizeQuaternion(value).forEach((component, index) => view.setFloat32(offset + index * 4, component, true));
}
