// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor } from '../../color/color.js';
import type { SceneColor, RGBA } from '../../color/types.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import { markerOffset } from '../../records/layouts/built-ins.js';
import { encodeMarker } from '../../records/layouts/codecs.js';
import type * as records from '../../records/packed-record-buffer.js';
import { copyVec3, MutableVector3View } from '../../records/packed-record-buffer.js';
import type { ExternalMarkerSource } from '../../records/packed-record-source.js';
import { markerPose, type MarkerIdentity, OutlinedMarkerRecord, PackedMarkerBuffer } from './record-format.js';

export interface MarkerInit {
  readonly featureId?: number;
  readonly position?: Readonly<Vec3>;
  readonly orientation?: Readonly<Quaternion>;
  readonly scale?: Readonly<Vec3>;
  readonly color?: SceneColor;
  readonly outlineColor?: SceneColor;
}

export interface Marker extends MarkerIdentity {
  readonly position: records.MutableVector3;
  readonly orientation: records.MutableQuaternion;
  readonly scale: records.MutableVector3;
  get outlineColor(): RGBA;
  set outlineColor(value: SceneColor);
}

export type MarkerSource = MarkerBuffer | ExternalMarkerSource;

/** Fixed-capacity, mutable storage for packed marker records. */
export class MarkerBuffer extends PackedMarkerBuffer<MarkerInit, Marker> {
  constructor(options: records.RecordBufferOptions<MarkerInit>) {
    super(options, { defaultInit: () => ({}), createHandle, kind: 'marker', writeRecord });
  }
}

function writeRecord(view: DataView, offset: number, init: MarkerInit): void {
  encodeMarker(view, offset, {
    position: copyVec3(init.position ?? [0, 0, 0]),
    orientation: copyQuaternion(init.orientation ?? [0, 0, 0, 1]),
    scale: copyVec3(init.scale ?? [1, 1, 1]),
    color: resolveSceneColor(init.color ?? [1, 1, 1, 1]),
    outlineColor: resolveSceneColor(init.outlineColor ?? [0, 0, 0, 0])
  });
}

function createHandle(record: records.RecordHandleOptions): Marker {
  return Object.assign(new OutlinedMarkerRecord(record), markerPose(record), {
    scale: new MutableVector3View(record, markerOffset.scale)
  });
}

function copyQuaternion(value: Readonly<Quaternion>): Quaternion {
  return [value[0], value[1], value[2], value[3]];
}
