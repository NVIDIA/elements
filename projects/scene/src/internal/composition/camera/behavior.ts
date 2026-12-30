// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { reportError, reportWarning } from '../../diagnostics/reporter.service.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import { isFiniteQuaternion, toFiniteVec3 } from '../../math/tuples.js';
import type { ScenePose } from '../../math/types.js';
import type * as config from './configuration.js';
import { cameraInput } from './input.js';
import type { SceneCameraProjection, CameraTarget, OrbitCameraState } from './math.js';

interface OrbitCameraContribution extends Readonly<OrbitCameraState> {
  readonly kind: 'orbit';
  readonly maxDistance: number;
  readonly minDistance: number;
}

interface FollowCameraContribution {
  readonly frame: string;
  readonly kind: 'follow';
  readonly followMode: config.SceneCameraFollowMode;
}

interface TopCameraContribution extends Readonly<OrbitCameraState> {
  readonly kind: 'top';
}

interface PoseCameraContribution {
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
} satisfies Record<config.CameraPropertyName, readonly config.SceneCameraBehavior[]>);
const cameraPropertyBehaviors: [string, readonly config.SceneCameraBehavior[]][] = Object.entries(
  SCENE_CAMERA_PROPERTY_BEHAVIORS
);

function freezeBehaviorTable<Table extends Readonly<Record<string, readonly config.SceneCameraBehavior[]>>>(
  table: Table
): Table {
  Object.values(table).forEach(Object.freeze);
  return Object.freeze(table);
}

/** Applies camera navigation state without treating it as a new authored override. */
export function setCameraRuntimeProperties(
  camera: config.CameraElement,
  properties: Partial<config.CameraConfiguration>
): void {
  cameraInput(camera).applyRuntimeWrite(() => Object.assign(camera, properties));
}

/** Normalizes camera inputs and reports camera diagnostics. */
export function getCameraContribution(camera: config.CameraElement): CameraBehaviorContribution | null {
  updateCompatibilityDiagnostics(camera);
  if (camera.disabled) {
    reportCameraError(camera, 'orbit', false);
    reportCameraError(camera, 'frame', false);
    return null;
  }

  switch (camera.behavior) {
    case 'orbit':
    case 'top':
      return getNavigationContribution(camera, camera.behavior);
    case 'follow':
      return getFollowContribution(camera);
    case 'pose':
      return getPoseContribution(camera);
    default: {
      const exhaustiveCheck: never = camera.behavior;
      throw new TypeError(`Unsupported camera behavior: ${exhaustiveCheck}`);
    }
  }
}

const cameraErrors = {
  conflict: {
    code: 'camera-slot-conflict',
    message: 'Another camera behavior in this scene writes the same camera state field.'
  },
  frame: {
    code: 'frame-unresolved',
    message: 'The frame reference must resolve to one uniquely named valid frame in this scene.'
  },
  follow: {
    code: 'frame-unresolved',
    message: 'The camera follow frame must resolve to one uniquely named frame in this scene.'
  },
  orbit: {
    code: 'camera-range',
    message:
      'Camera orbit target and angles must be finite; distance and limits must be positive with min-distance no greater than distance and distance no greater than max-distance; polarAngle must be in [0, π], and the active projection size must be valid.'
  },
  top: {
    code: 'camera-range',
    message:
      'Camera top target must be finite; altitude and orthographic extent must be positive and finite; and clipping distances must satisfy 0 < near < far.'
  },
  pose: {
    code: 'camera-range',
    message:
      'Camera pose position and orientation must be finite, orientation must be nonzero, and the active projection and clipping distances must be valid.'
  }
} as const;

export function reportCameraError(
  camera: config.CameraElement,
  error: keyof typeof cameraErrors,
  active: boolean
): void {
  const { code, message } = cameraErrors[error];
  reportError(camera, code, active && message);
}

function getNavigationContribution(
  camera: config.CameraElement,
  kind: 'orbit' | 'top'
): OrbitCameraContribution | TopCameraContribution | null {
  reportCameraError(camera, 'frame', false);
  const target = getCameraTarget(camera);
  const projection = getCameraProjection(camera, kind === 'top' ? 'orthographic' : camera.projection);
  const altitude = kind === 'top' ? camera.altitude : 0;
  const valid =
    target !== null &&
    projection !== null &&
    (kind === 'top' ? Number.isFinite(altitude) && altitude > 0 : isValidOrbit(camera));
  reportCameraError(camera, kind, !valid);
  if (!valid) return null;
  if (kind === 'top')
    return {
      offset: { distance: altitude, polarAngle: 0, azimuth: 0 },
      kind,
      projection,
      target
    };
  return {
    kind,
    offset: { distance: camera.distance, polarAngle: camera.polarAngle, azimuth: camera.azimuth },
    maxDistance: camera.maxDistance,
    minDistance: camera.minDistance,
    projection,
    target
  };
}

function isValidOrbit({ distance, polarAngle, azimuth, minDistance, maxDistance }: config.CameraElement): boolean {
  return (
    [distance, polarAngle, azimuth, minDistance, maxDistance].every(Number.isFinite) &&
    minDistance > 0 &&
    minDistance <= distance &&
    distance <= maxDistance &&
    polarAngle >= 0 &&
    polarAngle <= Math.PI
  );
}

function getFollowContribution(camera: config.CameraElement): FollowCameraContribution | null {
  reportCameraError(camera, 'orbit', false);
  const frame = camera.frame?.trim() ?? '';
  const followMode = camera.followMode === 'pose' ? 'pose' : 'position';
  const valid = frame.length > 0;
  reportCameraError(camera, 'follow', !valid);
  return valid ? { frame, kind: 'follow', followMode } : null;
}

function getPoseContribution(camera: config.CameraElement): PoseCameraContribution | null {
  const pose = getCameraPose(camera);
  const projection = getCameraProjection(camera);
  const valid = pose !== null && projection !== null;
  reportCameraError(camera, 'pose', !valid);
  return valid ? { frame: camera.frame?.trim() ?? '', kind: 'pose', pose, projection } : null;
}

function getCameraTarget(camera: config.CameraElement): CameraTarget | null {
  const position = toFiniteVec3(camera.target);
  return position && Number.isFinite(camera.heading) ? { position, heading: camera.heading } : null;
}

function getCameraProjection(camera: config.CameraElement, mode = camera.projection): SceneCameraProjection | null {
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

function updateCompatibilityDiagnostics(camera: config.CameraElement): void {
  const tracking = cameraInput(camera);
  for (const [propertyName, behaviors] of cameraPropertyBehaviors) {
    const active = tracking.isExplicit(propertyName) && !behaviors.includes(camera.behavior);
    reportWarning(
      camera,
      { code: 'camera-property-inactive', episodeKey: `camera-property-inactive:${propertyName}` },
      active && `Camera ${propertyName} does not control the ${camera.behavior} behavior.`
    );
  }
}

export function cameraPropertyFromAttribute(attribute: string): config.CameraPropertyName | undefined {
  const propertyName = attribute.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
  return propertyName in SCENE_CAMERA_PROPERTY_BEHAVIORS ? (propertyName as config.CameraPropertyName) : undefined;
}

function getCameraPose(camera: config.CameraElement): ScenePose | null {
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
