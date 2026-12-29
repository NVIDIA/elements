// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor } from '../../color/color.js';
import type { SceneColor, RGBA } from '../../color/types.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import { writeMarker } from '../../records/layouts/codecs.js';
import type {
  MutableQuaternion,
  MutableVector3,
  RecordBufferOptions,
  RecordHandleOptions
} from '../../records/packed-record-buffer.js';
import type { ExternalMarkerSource } from '../../records/packed-record-source.js';
import {
  createMarkerOrientationView,
  createMarkerVectorView,
  MARKER_POSITION_OFFSET,
  MARKER_SCALE_OFFSET,
  type MarkerIdentity,
  OutlinedMarkerRecord,
  PackedMarkerBuffer
} from './record-format.js';

export interface MarkerInit {
  readonly featureId?: number;
  readonly position?: Readonly<Vec3>;
  readonly orientation?: Readonly<Quaternion>;
  readonly scale?: Readonly<Vec3>;
  readonly color?: SceneColor;
  readonly outlineColor?: SceneColor;
}

export interface Marker extends MarkerIdentity {
  readonly position: MutableVector3;
  readonly orientation: MutableQuaternion;
  readonly scale: MutableVector3;
  get outlineColor(): RGBA;
  set outlineColor(value: SceneColor);
}

export type MarkerSource = MarkerBuffer | ExternalMarkerSource;

/** Fixed-capacity, mutable storage for packed marker records. */
export class MarkerBuffer extends PackedMarkerBuffer<MarkerInit, Marker> {
  constructor(options: RecordBufferOptions<MarkerInit>) {
    super(options, { defaultInit: () => ({}), handle: MarkerHandle, kind: 'marker', writeRecord });
  }
}

function writeRecord(bytes: Uint8Array, index: number, init: MarkerInit): void {
  writeMarker(bytes, index, {
    position: copyVec3(init.position ?? [0, 0, 0]),
    orientation: copyQuaternion(init.orientation ?? [0, 0, 0, 1]),
    scale: copyVec3(init.scale ?? [1, 1, 1]),
    color: resolveSceneColor(init.color ?? [1, 1, 1, 1]),
    outlineColor: resolveSceneColor(init.outlineColor ?? [0, 0, 0, 0])
  });
}

class MarkerHandle extends OutlinedMarkerRecord implements Marker {
  readonly position: MutableVector3;
  readonly orientation: MutableQuaternion;
  readonly scale: MutableVector3;

  constructor(options: RecordHandleOptions) {
    super(options);
    this.position = createMarkerVectorView(options, MARKER_POSITION_OFFSET);
    this.orientation = createMarkerOrientationView(options);
    this.scale = createMarkerVectorView(options, MARKER_SCALE_OFFSET);
  }
}

function copyVec3(value: Readonly<Vec3>): Vec3 {
  return [value[0], value[1], value[2]];
}

function copyQuaternion(value: Readonly<Quaternion>): Quaternion {
  return [value[0], value[1], value[2], value[3]];
}
