// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';

import type { SceneErrorCode } from '../../diagnostics/errors.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { trackSceneInputs } from '../../dom/track-inputs.js';
import { composePreciseMat4 } from '../../math/mat4.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import { isFiniteQuaternion, isFiniteVec3 } from '../../math/tuples.js';
import type { Mat4Components, PreciseMat4, Quaternion, ScenePose, Vec3 } from '../../math/types.js';
import { Registration } from '../../structures/registration.js';
import { notifyOwningScene } from '../scene/notifications.js';
import { invalidatePointCache } from './point-cache.js';

export type FrameMatrix = PreciseMat4 & Mat4Components;

interface FrameTransform extends ScenePose {
  readonly localMatrix: FrameMatrix;
}

interface LocalFrameState {
  failures?: Set<string>;
  /** Undefined while invalid, null for a valid identity transform. */
  transform: FrameTransform | null | undefined;
}

const frameStates = new Registration<HTMLElement, LocalFrameState>('Element is not a registered scene frame.');
const unregisteredFailures = new WeakMap<HTMLElement, Set<string>>();

/** Normalize omitted pose components before synchronously applying each assignment. */
export function trackPoseInputs<Host extends LitElement>(prototype: Host, apply: (host: Host) => void): void {
  trackSceneInputs(prototype, ['position', 'orientation'], {
    normalize: value => value ?? null,
    enumerable: true,
    record(host) {
      apply(host);
      return undefined;
    }
  });
}

export function registerFrameState(frame: HTMLElement): void {
  const failures = frameStates.get(frame)?.failures ?? unregisteredFailures.get(frame);
  unregisteredFailures.delete(frame);
  frameStates.set(frame, { failures, transform: null });
  invalidatePointCache(frame);
}

export function getLocalFrameState(frame: HTMLElement): Readonly<LocalFrameState> | undefined {
  return frameStates.get(frame);
}

export function localFrameIsValid(element: HTMLElement): boolean | undefined {
  const state = frameStates.get(element);
  if (state) return state.transform !== undefined && !state.failures;
  return unregisteredFailures.has(element) ? false : undefined;
}

export const isFrameStateRegistered = frameStates.registered;

/** Valid pose capture must preserve independent input failures. */
export function setFrameConstraint(element: HTMLElement, code: string, valid: boolean): void {
  const state = frameStates.get(element);
  const previous = state ? state.failures : unregisteredFailures.get(element);
  if (valid === !previous?.has(code)) return;
  const failures = previous ?? new Set<string>();
  if (valid) failures.delete(code);
  else failures.add(code);
  const next = failures.size > 0 ? failures : undefined;
  if (state) state.failures = next;
  else if (next) unregisteredFailures.set(element, next);
  else unregisteredFailures.delete(element);
  invalidatePointCache(element);
  notifyOwningScene(element, Boolean(previous) === Boolean(next) ? 'render' : 'frame-validity');
}

/** Updates frame validity before dispatching its diagnostic event. */
export function reportFrameConstraint(element: HTMLElement, code: SceneErrorCode, message: string | false): void {
  setFrameConstraint(element, code, message === false);
  reportError(element, code, message);
}

export function notifyFrameStateChange(frame: HTMLElement): void {
  frameStates.require(frame);
  notifyOwningScene(frame, 'composition');
}

/** Applies omitted pose defaults and checks authored components before composition. */
export function captureFramePose(position: Vec3 | null, orientation: Quaternion | null): ScenePose | null {
  const pose: ScenePose = { position: position ?? [0, 0, 0], orientation: orientation ?? [0, 0, 0, 1] };
  return isFiniteVec3(pose.position) && isFiniteQuaternion(pose.orientation) && Math.hypot(...pose.orientation) !== 0
    ? pose
    : null;
}

export function setFrameTransform(frame: HTMLElement, pose: ScenePose | 'invalid' | 'identity'): void {
  const transform = pose === 'invalid' ? undefined : pose === 'identity' ? null : normalizeFrameTransform(pose);
  const state = frameStates.require(frame);
  if (state.transform === transform) return;
  const validityChanged = (state.transform === undefined) !== (transform === undefined);
  state.transform = transform;
  invalidatePointCache(frame);
  notifyOwningScene(frame, validityChanged ? 'frame-validity' : 'render');
}

export function getFramePose(frame: HTMLElement): ScenePose {
  const { transform } = frameStates.require(frame);
  if (transform === undefined) throw new DOMException('The frame has an invalid pose.', 'InvalidStateError');
  return transform
    ? { position: [...transform.position], orientation: [...transform.orientation] }
    : { orientation: [0, 0, 0, 1], position: [0, 0, 0] };
}

function normalizeFrameTransform(value: unknown): FrameTransform {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('Frame transform must be an object.');
  }
  if (Reflect.has(value, 'stamp')) {
    throw new TypeError('Frame transforms do not accept timestamps.');
  }
  const position: unknown = Reflect.get(value, 'position');
  const orientation: unknown = Reflect.get(value, 'orientation');
  if (!isFiniteVec3(position) || !isFiniteQuaternion(orientation)) {
    throw new RangeError('Frame transforms require finite position and orientation components.');
  }
  const translation: Vec3 = [...position];
  const rotation = normalizeQuaternion(orientation);
  return { position: translation, orientation: rotation, localMatrix: composePreciseMat4(translation, rotation) };
}
