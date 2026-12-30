// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Quaternion, Vec3 } from '../../math/types.js';
import type { CameraTarget, OrbitCameraState, SceneCameraProjection } from './math.js';

export type SceneCameraBehavior = 'orbit' | 'follow' | 'top' | 'pose';
export type SceneCameraFollowMode = 'position' | 'pose';
export type SceneCameraProjectionMode = SceneCameraProjection['mode'];

type OrbitOffset = OrbitCameraState['offset'];

/** Configuration consumed by camera behavior resolution and navigation. */
export interface CameraConfiguration extends OrbitOffset, Pick<CameraTarget, 'heading'> {
  altitude: number;
  behavior: SceneCameraBehavior;
  disabled: boolean;
  far: number;
  verticalFieldOfView: number;
  frame: string | null;
  frustumHeight: number;
  maxDistance: number;
  minDistance: number;
  followMode: SceneCameraFollowMode;
  near: number;
  orientation: Quaternion;
  position: Vec3;
  projection: SceneCameraProjectionMode;
  target: Vec3;
}

export type CameraPropertyName = keyof CameraConfiguration;
export type CameraElement = HTMLElement & CameraConfiguration;
