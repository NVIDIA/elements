// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as cameraMath from './math.js';
import { assertOrbitCameraState, copyOrbitCameraState, DEFAULT_ORBIT_CAMERA_STATE } from './math.js';

export type CameraField =
  | 'pose'
  | 'target.position'
  | 'target.heading'
  | 'offset.distance'
  | 'offset.polarAngle'
  | 'offset.azimuth'
  | 'projection';

export interface CameraStatePatch {
  readonly target?: Partial<cameraMath.CameraTarget>;
  readonly offset?: Partial<cameraMath.OrbitCameraState['offset']>;
  readonly projection?: cameraMath.SceneCameraProjection;
}

interface CameraResolutionInputs {
  readonly prior?: cameraMath.OrbitCameraState;
  readonly patches?: readonly (CameraStatePatch | undefined)[];
}

/** Resolves camera behavior contributions over the prior state. */
export function resolveCameraState(inputs: CameraResolutionInputs = {}): cameraMath.OrbitCameraState {
  const state = copyOrbitCameraState(inputs.prior ?? DEFAULT_ORBIT_CAMERA_STATE);
  for (const patch of inputs.patches ?? []) applyPatch(state, patch);
  assertOrbitCameraState(state);
  return state;
}

function applyPatch(state: cameraMath.OrbitCameraState, patch: CameraStatePatch | undefined): void {
  if (!patch) return;
  if (patch.target) {
    if (patch.target.position) state.target.position = [...patch.target.position];
    if (patch.target.heading !== undefined) state.target.heading = patch.target.heading;
  }
  if (patch.offset) {
    if (patch.offset.distance !== undefined) state.offset.distance = patch.offset.distance;
    if (patch.offset.polarAngle !== undefined) state.offset.polarAngle = patch.offset.polarAngle;
    if (patch.offset.azimuth !== undefined) state.offset.azimuth = patch.offset.azimuth;
  }
  if (patch.projection) state.projection = { ...patch.projection };
}
