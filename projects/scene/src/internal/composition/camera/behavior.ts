// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  FRAME_UNRESOLVED,
  CAMERA_PROPERTY_INACTIVE,
  CAMERA_RANGE,
  CAMERA_SLOT_CONFLICT
} from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import { isFiniteQuaternion, toFiniteVec3 } from '../../math/tuples.js';
import type { ScenePose } from '../../math/types.js';
import type { CameraElement, CameraPropertyName, SceneCameraBehavior, SceneCameraFollowMode } from './configuration.js';
import { cameraInput } from './input.js';
import type { SceneCameraProjection, CameraTarget, OrbitCameraState } from './math.js';
import type { CameraField } from './state.js';

const ORBIT_FIELDS = ['offset.distance', 'offset.polarAngle', 'offset.azimuth', 'projection'] as const;
const TOP_FIELDS = ['target.position', 'target.heading', ...ORBIT_FIELDS] as const;
const POSE_FIELDS = ['pose', 'projection'] as const;
const FOLLOW_FIELDS = {
  position: ['target.position'],
  pose: ['target.position', 'target.heading']
} as const satisfies Record<SceneCameraFollowMode, readonly CameraField[]>;

interface OrbitCameraContribution extends Readonly<OrbitCameraState> {
  readonly fields: readonly CameraField[];
  readonly kind: 'orbit';
  readonly maxDistance: number;
  readonly minDistance: number;
}

interface FollowCameraContribution {
  readonly fields: readonly ('target.position' | 'target.heading')[];
  readonly frame: string;
  readonly kind: 'follow';
  readonly followMode: SceneCameraFollowMode;
}

interface TopCameraContribution extends Readonly<OrbitCameraState> {
  readonly fields: typeof TOP_FIELDS;
  readonly kind: 'top';
}

interface PoseCameraContribution {
  readonly fields: typeof POSE_FIELDS;
  readonly frame: string;
  readonly kind: 'pose';
  readonly pose: ScenePose;
  readonly projection: SceneCameraProjection;
}

export type CameraBehaviorContribution =
  | OrbitCameraContribution
  | FollowCameraContribution
  | TopCameraContribution
  | PoseCameraContribution;

/** Authoritative behavior compatibility for public camera configuration. */
export const SCENE_CAMERA_PROPERTY_BEHAVIORS = freezeBehaviorTable({
  altitude: ['top'],
  behavior: ['pose', 'orbit', 'follow', 'top'],
  disabled: ['pose', 'orbit', 'follow', 'top'],
  distance: ['orbit'],
  far: ['pose', 'orbit', 'top'],
  verticalFieldOfView: ['pose', 'orbit'],
  frame: ['pose', 'follow'],
  frustumHeight: ['pose', 'orbit', 'top'],
  heading: ['orbit', 'top'],
  maxDistance: ['orbit'],
  minDistance: ['orbit'],
  followMode: ['follow'],
  near: ['pose', 'orbit', 'top'],
  orientation: ['pose'],
  polarAngle: ['orbit'],
  position: ['pose'],
  projection: ['pose', 'orbit'],
  target: ['orbit', 'top'],
  azimuth: ['orbit']
} satisfies Readonly<Record<CameraPropertyName, readonly SceneCameraBehavior[]>>);
const cameraPropertyBehaviors = Object.entries(SCENE_CAMERA_PROPERTY_BEHAVIORS);

function freezeBehaviorTable<Table extends Readonly<Record<string, readonly SceneCameraBehavior[]>>>(
  table: Table
): Table {
  Object.values(table).forEach(Object.freeze);
  return Object.freeze(table);
}

/** Applies camera navigation state without treating it as a new authored override. */
export function setCameraRuntimeProperty<Property extends CameraPropertyName>(
  camera: CameraElement,
  propertyName: Property,
  value: CameraElement[Property]
): void {
  cameraInput(camera).applyRuntimeWrite(() => {
    camera[propertyName] = value;
  });
}

/** Normalizes camera inputs and reports camera diagnostics. */
export const sceneCameraController = {
  getContribution(camera: CameraElement): CameraBehaviorContribution | null {
    updateCompatibilityDiagnostics(camera);
    if (camera.disabled) {
      clearBehaviorConfiguration(camera);
      return null;
    }

    switch (camera.behavior) {
      case 'orbit':
        return getOrbitContribution(camera);
      case 'follow':
        return getFollowContribution(camera);
      case 'top':
        return getTopContribution(camera);
      case 'pose':
        return getPoseContribution(camera);
      default: {
        const exhaustiveCheck: never = camera.behavior;
        throw new TypeError(`Unsupported camera behavior: ${exhaustiveCheck}`);
      }
    }
  },

  reportConflict(camera: CameraElement, active: boolean): void {
    reportCameraError(camera, 'conflict', active);
  },

  reportFrameResolution(camera: CameraElement, resolved: boolean): void {
    reportCameraError(camera, 'frame', !resolved);
  }
};

const cameraErrors = {
  conflict: {
    code: CAMERA_SLOT_CONFLICT,
    message: 'Another camera behavior in this scene writes the same camera state field.'
  },
  frame: {
    code: FRAME_UNRESOLVED,
    message: 'The frame reference must resolve to one uniquely named valid frame in this scene.'
  },
  follow: {
    code: FRAME_UNRESOLVED,
    message: 'The camera follow frame must resolve to one uniquely named frame in this scene.'
  },
  orbit: {
    code: CAMERA_RANGE,
    message:
      'Camera orbit target and angles must be finite; distance and limits must be positive with min-distance no greater than distance and distance no greater than max-distance; polarAngle must be in [0, π], and the active projection size must be valid.'
  },
  top: {
    code: CAMERA_RANGE,
    message:
      'Camera top target must be finite; altitude and orthographic extent must be positive and finite; and clipping distances must satisfy 0 < near < far.'
  },
  pose: {
    code: CAMERA_RANGE,
    message:
      'Camera pose position and orientation must be finite, orientation must be nonzero, and the active projection and clipping distances must be valid.'
  }
} as const;

function reportCameraError(camera: CameraElement, error: keyof typeof cameraErrors, active: boolean): void {
  const { code, message } = cameraErrors[error];
  diagnosticReporterService.update(camera, code, { active, message });
}

function getOrbitContribution(camera: CameraElement): OrbitCameraContribution | null {
  sceneCameraController.reportFrameResolution(camera, true);
  const target = getCameraTarget(camera);
  const projection = getCameraProjection(camera);
  const valid = target !== null && projection !== null && isValidOrbit(camera);
  reportCameraError(camera, 'orbit', !valid);
  return valid
    ? {
        fields: ORBIT_FIELDS,
        kind: 'orbit',
        offset: { distance: camera.distance, polarAngle: camera.polarAngle, azimuth: camera.azimuth },
        maxDistance: camera.maxDistance,
        minDistance: camera.minDistance,
        projection,
        target
      }
    : null;
}

function isValidOrbit({ distance, polarAngle, azimuth, minDistance, maxDistance }: CameraElement): boolean {
  return (
    Number.isFinite(distance) &&
    Number.isFinite(polarAngle) &&
    Number.isFinite(azimuth) &&
    Number.isFinite(minDistance) &&
    Number.isFinite(maxDistance) &&
    minDistance > 0 &&
    minDistance <= distance &&
    distance <= maxDistance &&
    polarAngle >= 0 &&
    polarAngle <= Math.PI
  );
}

function getFollowContribution(camera: CameraElement): FollowCameraContribution | null {
  reportCameraError(camera, 'orbit', false);
  const frame = camera.frame?.trim() ?? '';
  const followMode = camera.followMode === 'pose' ? 'pose' : 'position';
  const valid = frame.length > 0;
  reportCameraError(camera, 'follow', !valid);
  return valid
    ? {
        fields: FOLLOW_FIELDS[followMode],
        frame,
        kind: 'follow',
        followMode
      }
    : null;
}

function getTopContribution(camera: CameraElement): TopCameraContribution | null {
  sceneCameraController.reportFrameResolution(camera, true);
  const target = getCameraTarget(camera);
  const projection = getCameraProjection(camera, 'orthographic');
  const { altitude } = camera;
  const valid = target !== null && projection !== null && Number.isFinite(altitude) && altitude > 0;
  reportCameraError(camera, 'top', !valid);
  return valid
    ? {
        fields: TOP_FIELDS,
        offset: { distance: altitude, polarAngle: 0, azimuth: 0 },
        kind: 'top',
        projection,
        target
      }
    : null;
}

function getPoseContribution(camera: CameraElement): PoseCameraContribution | null {
  const pose = getCameraPose(camera);
  const projection = getCameraProjection(camera);
  const valid = pose !== null && projection !== null;
  reportCameraError(camera, 'pose', !valid);
  return valid
    ? {
        fields: POSE_FIELDS,
        frame: camera.frame?.trim() ?? '',
        kind: 'pose',
        pose,
        projection
      }
    : null;
}

function getCameraTarget(camera: CameraElement): CameraTarget | null {
  const position = toFiniteVec3(camera.target);
  return position && Number.isFinite(camera.heading) ? { position, heading: camera.heading } : null;
}

function getCameraProjection(camera: CameraElement, mode = camera.projection): SceneCameraProjection | null {
  if (!isValidClipping(camera.near, camera.far)) return null;
  if (mode === 'orthographic') {
    return Number.isFinite(camera.frustumHeight) && camera.frustumHeight > 0
      ? { mode: 'orthographic', frustumHeight: camera.frustumHeight, near: camera.near, far: camera.far }
      : null;
  }
  return Number.isFinite(camera.verticalFieldOfView) &&
    camera.verticalFieldOfView > 0 &&
    camera.verticalFieldOfView < Math.PI
    ? { mode: 'perspective', verticalFieldOfView: camera.verticalFieldOfView, near: camera.near, far: camera.far }
    : null;
}

function updateCompatibilityDiagnostics(camera: CameraElement): void {
  for (const [name, behaviors] of cameraPropertyBehaviors) {
    const propertyName = name as CameraPropertyName;
    const compatibleBehaviors = behaviors as readonly SceneCameraBehavior[];
    const active = cameraInput(camera).isExplicit(propertyName) && !compatibleBehaviors.includes(camera.behavior);
    diagnosticReporterService.update(camera, CAMERA_PROPERTY_INACTIVE, {
      active,
      episodeKey: `${CAMERA_PROPERTY_INACTIVE}:${propertyName}`,
      message: `Camera ${propertyName} does not control the ${camera.behavior} behavior.`,
      severity: 'warning'
    });
  }
}

export function cameraPropertyFromAttribute(attribute: string): CameraPropertyName | undefined {
  const propertyName = attribute.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  return propertyName in SCENE_CAMERA_PROPERTY_BEHAVIORS ? (propertyName as CameraPropertyName) : undefined;
}

function getCameraPose(camera: CameraElement): ScenePose | null {
  const position = toFiniteVec3(camera.position);
  if (!position || !isFiniteQuaternion(camera.orientation)) return null;
  try {
    return { position, orientation: normalizeQuaternion(camera.orientation) };
  } catch {
    return null;
  }
}

function isValidClipping(near: number, far: number): boolean {
  return Number.isFinite(near) && Number.isFinite(far) && near > 0 && near < far;
}

function clearBehaviorConfiguration(camera: CameraElement): void {
  reportCameraError(camera, 'orbit', false);
  sceneCameraController.reportFrameResolution(camera, true);
}
