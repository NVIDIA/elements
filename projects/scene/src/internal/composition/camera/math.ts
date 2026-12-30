// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { multiplyPreciseMat4 } from '../../math/mat4.js';
import {
  assertClippingDistances,
  createCameraViewMatrix,
  createOrthographicMatrix,
  createPerspectiveMatrix
} from '../../math/projection.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import { isFiniteVec3 } from '../../math/tuples.js';
import type { PreciseMat4, Quaternion, ScenePose, Vec3 } from '../../math/types.js';
import type { SceneCameraFollowMode } from './configuration.js';

export const DEFAULT_NEAR = 0.01;
export const DEFAULT_FAR = 10_000;

export type SceneCameraProjection =
  | { readonly mode: 'perspective'; readonly verticalFieldOfView: number; readonly near: number; readonly far: number }
  | { readonly mode: 'orthographic'; readonly frustumHeight: number; readonly near: number; readonly far: number };

export interface SceneCameraState {
  readonly pose: ScenePose;
  readonly projection: SceneCameraProjection;
}

/** Orbit-specific authoring state retained by the interactive camera runtime. */
export interface OrbitCameraState {
  target: CameraTarget;
  offset: CameraOffset;
  projection: SceneCameraProjection;
}

export interface CameraTarget {
  position: Vec3;
  heading: number;
}

interface CameraOffset {
  distance: number;
  polarAngle: number;
  azimuth: number;
}

export type SceneCameraChangeSource = 'pointer' | 'keyboard' | 'wheel' | 'touch';

export interface SceneCameraChangeDetail {
  readonly cameraState: SceneCameraState;
  readonly source: SceneCameraChangeSource;
}

export const DEFAULT_ORBIT_CAMERA_STATE: OrbitCameraState = Object.freeze({
  target: Object.freeze({ position: Object.freeze([0, 0, 0] as Vec3) as Vec3, heading: 0 }),
  offset: Object.freeze({ distance: 12, polarAngle: Math.PI / 4, azimuth: -Math.PI / 2 }),
  projection: Object.freeze({
    mode: 'perspective' as const,
    verticalFieldOfView: Math.PI / 4,
    near: DEFAULT_NEAR,
    far: DEFAULT_FAR
  })
});

export const DEFAULT_CAMERA_STATE: SceneCameraState = freezeCameraState(
  orbitCameraStateToCameraState(DEFAULT_ORBIT_CAMERA_STATE)
);

export function copyCameraState(state: SceneCameraState): SceneCameraState {
  assertCameraState(state);
  return {
    pose: {
      position: [...state.pose.position],
      orientation: [...state.pose.orientation]
    },
    projection: copyCameraProjection(state.projection)
  };
}

export function copyOrbitCameraState(state: OrbitCameraState): OrbitCameraState {
  assertOrbitCameraState(state);
  return {
    target: { position: [...state.target.position], heading: state.target.heading },
    offset: { distance: state.offset.distance, polarAngle: state.offset.polarAngle, azimuth: state.offset.azimuth },
    projection: copyCameraProjection(state.projection)
  };
}

interface FollowTarget {
  readonly mode: SceneCameraFollowMode;
  readonly position?: Vec3;
  readonly heading?: number;
}

/** Composes navigation with the channels owned by a follow behavior. */
export function resolveCameraState(
  prior: OrbitCameraState,
  navigation = prior,
  follow?: FollowTarget
): OrbitCameraState {
  if (!follow) return copyOrbitCameraState(navigation);
  return copyOrbitCameraState({
    offset: navigation.offset,
    projection: navigation.projection,
    target: {
      position: follow.position ?? prior.target.position,
      heading: follow.mode === 'pose' ? (follow.heading ?? prior.target.heading) : navigation.target.heading
    }
  });
}

function copyCameraProjection(projection: SceneCameraProjection): SceneCameraProjection {
  const { mode, near, far } = projection;
  return mode === 'perspective'
    ? { mode, verticalFieldOfView: projection.verticalFieldOfView, near, far }
    : { mode, frustumHeight: projection.frustumHeight, near, far };
}

export function assertCameraState(state: SceneCameraState): void {
  if (!isCameraObject(state)) throw new TypeError('Camera state must be an object.');
  assertCameraPose(state.pose);
  assertProjection(state.projection);
}

function assertCameraPose(pose: ScenePose): void {
  if (!isCameraObject(pose)) throw new TypeError('Camera pose must be an object.');
  assertVec3(pose.position, 'pose.position');
  normalizeQuaternion(pose.orientation);
}

export function assertOrbitCameraState(state: OrbitCameraState): void {
  if (!isCameraObject(state)) throw new TypeError('Orbit camera state must be an object.');
  assertTarget(state.target);
  assertOffset(state.offset);
  assertProjection(state.projection);
}

function assertTarget(target: CameraTarget): void {
  if (!isCameraObject(target)) throw new TypeError('Camera target must be an object.');
  assertVec3(target.position, 'target.position');
  assertFinite(target.heading, 'target.heading');
}

function assertOffset(offset: CameraOffset): void {
  if (!isCameraObject(offset)) throw new TypeError('Camera offset must be an object.');
  assertFinite(offset.distance, 'offset.distance');
  assertFinite(offset.polarAngle, 'offset.polarAngle');
  assertFinite(offset.azimuth, 'offset.azimuth');
  if (offset.distance <= 0) throw new RangeError('Camera distance must be greater than zero.');
  if (offset.polarAngle < 0 || offset.polarAngle > Math.PI)
    throw new RangeError('Camera polarAngle must be in [0, π].');
}

function assertProjection(projection: SceneCameraProjection): void {
  if (!isCameraObject(projection)) throw new TypeError('Camera projection must be an object.');
  assertClippingDistances(projection.near, projection.far);
  switch (projection.mode) {
    case 'perspective':
      assertFinite(projection.verticalFieldOfView, 'projection.verticalFieldOfView');
      if (projection.verticalFieldOfView <= 0 || projection.verticalFieldOfView >= Math.PI) {
        throw new RangeError('Perspective verticalFieldOfView must be in (0, π).');
      }
      return;
    case 'orthographic':
      assertFinite(projection.frustumHeight, 'projection.frustumHeight');
      if (projection.frustumHeight <= 0) throw new RangeError('Frustum height must be greater than zero.');
      return;
    default:
      throw new TypeError('Camera projection mode is invalid.');
  }
}

function isCameraObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

/**
 * Creates a world-space optical pose whose +Z points from eye to target and −Y follows
 * the perpendicular component of up. Throws RangeError for nonfinite vectors, coincident
 * positions, zero up, or a parallel or nearly parallel up direction.
 */
export function createLookAtPose(eye: Readonly<Vec3>, target: Readonly<Vec3>, up: Readonly<Vec3>): ScenePose {
  assertVec3(eye, 'eye');
  assertVec3(target, 'target');
  assertVec3(up, 'up');
  const forward = normalizeDirection([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  return {
    position: [...eye],
    orientation: createCameraOrientation(forward, normalizeDirection(up), Number.EPSILON)
  };
}

export function orbitCameraStateToCameraState(state: OrbitCameraState): SceneCameraState {
  assertOrbitCameraState(state);
  const { distance, polarAngle } = state.offset;
  const azimuth = state.target.heading + state.offset.azimuth;
  const sine = Math.sin(polarAngle);
  const cosAzimuth = Math.cos(azimuth);
  const sinAzimuth = Math.sin(azimuth);
  const cosine = Math.cos(polarAngle);
  const radius = distance * sine;
  const [targetX, targetY, targetZ] = state.target.position;
  const position: Vec3 = [targetX + radius * cosAzimuth, targetY + radius * sinAzimuth, targetZ + distance * cosine];
  const forward: Vec3 = [-sine * cosAzimuth, -sine * sinAzimuth, -cosine];
  const referenceUp: Vec3 = Math.abs(sine) < 1e-4 ? [cosAzimuth, sinAzimuth, 0] : [0, 0, 1];
  return {
    pose: { position, orientation: createCameraOrientation(forward, referenceUp) },
    projection: copyCameraProjection(state.projection)
  };
}

export function createCameraViewProjection(state: SceneCameraState, aspect: number): PreciseMat4 {
  assertCameraState(state);
  if (!Number.isFinite(aspect) || aspect <= 0) throw new RangeError('Camera aspect must be positive and finite.');
  const view = createCameraViewMatrix(state.pose);
  const { projection } = state;
  const { near, far } = projection;
  const matrix =
    projection.mode === 'perspective'
      ? createPerspectiveMatrix(projection.verticalFieldOfView, aspect, near, far)
      : createOrthographicMatrix(projection.frustumHeight, aspect, near, far);
  return multiplyPreciseMat4(matrix, view);
}

export function clampOrbit(value: number, minimum: number, maximum: number): number {
  if (![value, minimum, maximum].every(Number.isFinite) || minimum > maximum)
    throw new RangeError('Invalid orbit limits.');
  return Math.min(maximum, Math.max(minimum, value));
}

interface OrbitDistanceLimits {
  readonly maxDistance: number;
  readonly minDistance: number;
}

const DEFAULT_ORBIT_DISTANCE_LIMITS: OrbitDistanceLimits = { maxDistance: 200, minDistance: 0.5 };

export function applyOrbitDrag(
  state: OrbitCameraState,
  movement: { readonly movementX: number; readonly movementY: number },
  limits: OrbitDistanceLimits = DEFAULT_ORBIT_DISTANCE_LIMITS
): OrbitCameraState {
  const { movementX, movementY } = movement;
  if (!Number.isFinite(movementX) || !Number.isFinite(movementY))
    throw new RangeError('Pointer movement must be finite.');
  const next = copyOrbitCameraState(state);
  next.offset.azimuth -= movementX * 0.005;
  next.offset.polarAngle = applyInteractiveOrbitPitch(next.offset.polarAngle, -movementY * 0.005);
  next.offset.distance = clampOrbit(next.offset.distance, limits.minDistance, limits.maxDistance);
  return next;
}

export function applyOrbitWheel(
  state: OrbitCameraState,
  deltaPixels: number,
  limits: OrbitDistanceLimits = DEFAULT_ORBIT_DISTANCE_LIMITS
): OrbitCameraState {
  if (!Number.isFinite(deltaPixels)) throw new RangeError('Wheel delta must be finite.');
  return applyOrbitZoom(state, state.offset.distance * Math.exp(deltaPixels * 0.001), limits);
}

export function applyOrbitZoom(
  state: OrbitCameraState,
  distance: number,
  limits: OrbitDistanceLimits = DEFAULT_ORBIT_DISTANCE_LIMITS
): OrbitCameraState {
  if (!Number.isFinite(distance)) throw new RangeError('Orbit distance must be finite.');
  const next = copyOrbitCameraState(state);
  next.offset.distance = clampOrbit(distance, limits.minDistance, limits.maxDistance);
  if (next.projection.mode === 'orthographic') {
    next.projection = {
      ...next.projection,
      frustumHeight: next.projection.frustumHeight * (next.offset.distance / state.offset.distance)
    };
  }
  return next;
}

export function applyOrbitKey(
  state: OrbitCameraState,
  key: string,
  limits: OrbitDistanceLimits = DEFAULT_ORBIT_DISTANCE_LIMITS
): OrbitCameraState | null {
  if (key === '+' || key === '=') return applyOrbitZoom(state, state.offset.distance / 1.1, limits);
  if (key === '-') return applyOrbitZoom(state, state.offset.distance * 1.1, limits);
  const next = copyOrbitCameraState(state);
  const angle = Math.PI / 36;
  if (key === 'ArrowLeft') next.offset.azimuth -= angle;
  else if (key === 'ArrowRight') next.offset.azimuth += angle;
  else if (key === 'ArrowUp') next.offset.polarAngle = applyInteractiveOrbitPitch(next.offset.polarAngle, -angle);
  else if (key === 'ArrowDown') next.offset.polarAngle = applyInteractiveOrbitPitch(next.offset.polarAngle, angle);
  else return null;
  next.offset.distance = clampOrbit(next.offset.distance, limits.minDistance, limits.maxDistance);
  return next;
}

function applyInteractiveOrbitPitch(polarAngle: number, delta: number): number {
  const next = polarAngle + delta;
  return next > 1e-4 && next < Math.PI - 1e-4 ? next : polarAngle;
}

export function pinchDistance(startDistance: number, relativeScale: number): number {
  if (!Number.isFinite(startDistance) || !Number.isFinite(relativeScale) || startDistance <= 0 || relativeScale <= 0) {
    throw new RangeError('Pinch distance inputs must be positive and finite.');
  }
  return startDistance / relativeScale;
}

export function quaternionFromBasis(right: Vec3, down: Vec3, forward: Vec3): Quaternion {
  const [m00, m10, m20] = right;
  const [m01, m11, m21] = down;
  const [m02, m12, m22] = forward;
  const trace = m00 + m11 + m22;
  let quaternion: Quaternion;
  if (trace > 0) {
    const scale = Math.sqrt(trace + 1) * 2;
    quaternion = [(m21 - m12) / scale, (m02 - m20) / scale, (m10 - m01) / scale, scale / 4];
  } else if (m00 > m11 && m00 > m22) {
    const scale = Math.sqrt(1 + m00 - m11 - m22) * 2;
    quaternion = [scale / 4, (m01 + m10) / scale, (m02 + m20) / scale, (m21 - m12) / scale];
  } else if (m11 > m22) {
    const scale = Math.sqrt(1 + m11 - m00 - m22) * 2;
    quaternion = [(m01 + m10) / scale, scale / 4, (m12 + m21) / scale, (m02 - m20) / scale];
  } else {
    const scale = Math.sqrt(1 + m22 - m00 - m11) * 2;
    quaternion = [(m02 + m20) / scale, (m12 + m21) / scale, scale / 4, (m10 - m01) / scale];
  }
  return normalizeQuaternion(quaternion);
}

function createCameraOrientation(forward: Vec3, referenceUp: Vec3, minimumSeparation = 0): Quaternion {
  const right = normalize(cross(forward, referenceUp), minimumSeparation);
  const [upX, upY, upZ] = cross(right, forward);
  return quaternionFromBasis(right, [-upX, -upY, -upZ], forward);
}

function normalizeDirection(vector: Readonly<Vec3>): Vec3 {
  // Keep the direction independent of the magnitude of the supplied vector.
  const scale = Math.max(Math.abs(vector[0]), Math.abs(vector[1]), Math.abs(vector[2]));
  if (!Number.isFinite(scale) || scale === 0) throw new RangeError('Camera direction is degenerate.');
  return normalize([vector[0] / scale, vector[1] / scale, vector[2] / scale]);
}

function cross(left: Readonly<Vec3>, right: Readonly<Vec3>): Vec3 {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0]
  ];
}

function normalize(vector: Vec3, minimumLength = 0): Vec3 {
  const length = Math.hypot(...vector);
  if (!Number.isFinite(length) || length <= minimumLength) throw new RangeError('Camera basis is degenerate.');
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite.`);
}

function assertVec3(value: unknown, name: string): asserts value is Vec3 {
  if (!isFiniteVec3(value)) throw new RangeError(`${name} must contain three finite values.`);
}

function freezeCameraState(state: SceneCameraState): SceneCameraState {
  Object.freeze(state.pose.position);
  Object.freeze(state.pose.orientation);
  Object.freeze(state.pose);
  Object.freeze(state.projection);
  return Object.freeze(state);
}
