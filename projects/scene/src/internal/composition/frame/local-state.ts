// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';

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

export function setFrameTransform(frame: HTMLElement, transform: ScenePose): void {
  const state = frameStates.require(frame);
  applyFrameTransform(frame, state, normalizeFrameTransform(transform));
}

export function clearFrameTransform(frame: HTMLElement): void {
  const state = frameStates.require(frame);
  if (state.transform !== null) applyFrameTransform(frame, state, null);
}

function applyFrameTransform(
  frame: HTMLElement,
  state: LocalFrameState,
  transform: LocalFrameState['transform']
): void {
  const validityChanged = (state.transform === undefined) !== (transform === undefined);
  state.transform = transform;
  invalidatePointCache(frame);
  notifyOwningScene(frame, validityChanged ? 'frame-validity' : 'render');
}

export function invalidateFrameTransform(frame: HTMLElement): void {
  const state = frameStates.require(frame);
  if (state.transform !== undefined) applyFrameTransform(frame, state, undefined);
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
  assertNumberTuple(position, 3, 'Position');
  assertNumberTuple(orientation, 4, 'Orientation');
  const translation: Vec3 = [...position];
  const rotation = normalizeQuaternion(orientation);
  return { position: translation, orientation: rotation, localMatrix: composePreciseMat4(translation, rotation) };
}

function assertNumberTuple(value: unknown, length: 3, label: string): asserts value is Vec3;
function assertNumberTuple(value: unknown, length: 4, label: string): asserts value is Quaternion;
function assertNumberTuple(value: unknown, length: 3 | 4, label: string): void {
  if (!Array.isArray(value) || value.length !== length || value.some(item => typeof item !== 'number')) {
    throw new TypeError(`${label} must contain exactly ${length} numbers.`);
  }
  if (value.findIndex(item => !Number.isFinite(item)) >= 0) {
    throw new RangeError(`${label} components must be finite.`);
  }
}
