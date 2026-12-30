// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { writePackedColor } from '../../color/color.js';
import { readRGBA8 } from '../../color/rgba8.js';
import type { RGBA, SceneColor } from '../../color/types.js';
import type { Quaternion } from '../../math/types.js';
import { MARKER, markerOffset } from '../../records/layouts/built-ins.js';
import { writeMarkerQuaternion } from '../../records/layouts/codecs.js';
import type * as records from '../../records/packed-record-buffer.js';
import { FeatureRecord, MutableVector3View, PackedRecordBuffer } from '../../records/packed-record-buffer.js';

export type SemanticMarkerKind = 'arrow' | 'cone' | 'cube' | 'cylinder' | 'marker' | 'pyramid' | 'sphere';

export const semanticMarkerKinds = new WeakMap<object, SemanticMarkerKind>();

export interface MarkerIdentityInit {
  readonly featureId?: number;
}

type MarkerBufferConfig<Init, Handle> = Pick<
  records.RecordFormat<SemanticMarkerKind, Init, Handle>,
  'kind' | 'createHandle' | 'defaultInit' | 'writeRecord'
>;

/** Packed storage and semantic branding shared by all marker buffers. */
export class PackedMarkerBuffer<Init extends MarkerIdentityInit, Handle> extends PackedRecordBuffer<
  'marker',
  Init,
  Handle
> {
  protected constructor(options: records.RecordBufferOptions<Init>, config: MarkerBufferConfig<Init, Handle>) {
    super(options, {
      ...config,
      kind: 'marker',
      readFeatureId: init => init.featureId,
      stride: MARKER.stride
    });
    semanticMarkerKinds.set(this, config.kind);
  }
}

export interface MarkerIdentity {
  readonly index: number;
  get color(): RGBA;
  set color(value: SceneColor);
  get featureId(): number | undefined;
  set featureId(value: number | undefined);
}

export const MARKER_COLOR = { offset: markerOffset.color, read: readRGBA8, write: writePackedColor };

export class OutlinedMarkerRecord extends FeatureRecord<RGBA> implements MarkerIdentity {
  readonly #record: records.RecordHandleOptions;

  constructor(record: records.RecordHandleOptions) {
    super(record, MARKER_COLOR);
    this.#record = record;
  }

  get outlineColor(): RGBA {
    return readRGBA8(this.#record.view, this.#record.offset + markerOffset['outline-color']);
  }

  set outlineColor(value: SceneColor) {
    writePackedColor(this.#record.view, this.#record.offset + markerOffset['outline-color'], value);
    this.#record.notifyMutation();
  }
}

export function markerPose(options: records.RecordHandleOptions) {
  return {
    position: new MutableVector3View(options, markerOffset.position),
    orientation: new MarkerQuaternionView(options, markerOffset.orientation)
  };
}

export class MarkerQuaternionView implements records.MutableQuaternion {
  readonly #record: records.RecordView;
  readonly #offset: number;

  constructor(record: records.RecordView, field: number) {
    this.#record = record;
    this.#offset = record.offset + field;
  }

  get x(): number {
    return this.#record.view.getFloat32(this.#offset, true);
  }

  get y(): number {
    return this.#record.view.getFloat32(this.#offset + 4, true);
  }

  get z(): number {
    return this.#record.view.getFloat32(this.#offset + 8, true);
  }

  get w(): number {
    return this.#record.view.getFloat32(this.#offset + 12, true);
  }

  set(...components: Quaternion): this {
    writeMarkerQuaternion(this.#record.view, this.#offset, components);
    this.#record.notifyMutation();
    return this;
  }

  toArray(): Quaternion {
    return [this.x, this.y, this.z, this.w];
  }
}
