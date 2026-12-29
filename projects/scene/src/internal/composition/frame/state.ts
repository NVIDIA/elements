// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { findParentCycles } from '../../algorithms/parent-graph.js';
import { FRAME_UNRESOLVED } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { composePreciseMat4, identityPreciseMat4, multiplyPreciseMat4 } from '../../math/mat4.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import { isFiniteQuaternion, isFiniteVec3 } from '../../math/tuples.js';
import type { Mat4, Mat4Components, PreciseMat4, Quaternion, ScenePose, Vec3 } from '../../math/types.js';
import { ParentEvaluation } from '../../structures/parent-evaluation.js';
import { Registration } from '../../structures/registration.js';
import { captureJointConnections, reportJointConnections } from '../joint/connections.js';
import { notifyOwningScene } from '../scene/notifications.js';
import { bindFrameConstraints, hasFrameConstraintFailure } from './constraints.js';
import { getLocalOpacity } from './opacity.js';
import { invalidatePointCache } from './point-cache.js';
import { resolveFrameName } from './registry.js';

type FrameMatrix = PreciseMat4 & Mat4Components;

interface FrameTransform extends ScenePose {
  readonly localMatrix: FrameMatrix;
}

interface FrameState {
  constraintValid: boolean;
  transform: FrameTransform | null;
  valid: boolean;
}

export const FRAME_SELECTOR = 'nve-scene-frame, nve-scene-joint, nve-scene-model, nve-scene-body';

const frameStates = new Registration<HTMLElement, FrameState>('Element is not a registered scene frame.');

/** Memoizes DOM ancestry for one synchronous render snapshot. Create a new instance after edits. */
export class FrameEvaluation {
  #opacity?: ParentEvaluation<HTMLElement, number>;
  #matrices?: ParentEvaluation<HTMLElement, FrameMatrix | null>;
  #validity?: ParentEvaluation<HTMLElement, boolean>;
  #visibility?: ParentEvaluation<HTMLElement, boolean>;
  #domVisibility?: ParentEvaluation<HTMLElement, boolean>;
  #parents?: ReadonlyMap<HTMLElement, HTMLElement | null>;
  #scene?: HTMLElement | null;

  constructor(scene?: HTMLElement) {
    if (scene) this.#initialize(scene);
  }

  /** Returns a shared world matrix, or null for an invalid chain. Treat returned matrices as read-only. */
  getWorldMatrix(element: HTMLElement): FrameMatrix | null {
    this.#initializeFor(element);
    this.#matrices ??= this.#inherit(identityPreciseMat4(), null, (ancestor, parent) =>
      this.#compose(ancestor, parent)
    );
    return this.#matrices.get(element);
  }

  /** Opacity follows the transform parent, including named references, and stops at the scene. */
  getOpacity(element: HTMLElement): number {
    this.#initializeFor(element);
    this.#opacity ??= this.#inherit(1, 0, (ancestor, parent) => parent * getLocalOpacity(ancestor));
    return this.#opacity.get(element);
  }

  isValid(element: HTMLElement): boolean {
    this.#initializeFor(element);
    this.#validity ??= this.#inherit(
      true,
      false,
      (ancestor, valid) => valid && (ancestor.localName === 'nve-scene' || localFrameIsValid(ancestor))
    );
    return this.#validity.get(element);
  }

  /** Includes hidden DOM ancestors even when a reference replaces the transform parent. */
  isVisible(element: HTMLElement): boolean {
    this.#initializeFor(element);
    if (!this.#parents) return element.closest('[hidden]') === null;
    this.#visibility ??= this.#inherit(
      true,
      false,
      (ancestor, visible) => visible && (ancestor.localName === 'nve-scene' || this.#isDomVisible(ancestor))
    );
    return this.#visibility.get(element);
  }

  #isDomVisible(element: HTMLElement): boolean {
    this.#domVisibility ??= new ParentEvaluation({
      getParent: ancestor => ancestor.parentElement ?? undefined,
      rootValue: true,
      invalidValue: false,
      reduce: (ancestor, visible) => visible && !ancestor.hasAttribute('hidden')
    });
    return this.#domVisibility.get(element);
  }

  #initializeFor(element: HTMLElement): void {
    if (this.#scene === undefined) this.#initialize(element.closest<HTMLElement>('nve-scene'));
  }

  #initialize(scene: HTMLElement | null): void {
    this.#scene = scene;
    this.#parents = scene ? sceneReferences.get(scene)?.parents : undefined;
  }

  #inherit<Value>(
    rootValue: Value,
    invalidValue: Value,
    reduce: (node: HTMLElement, value: Value) => Value
  ): ParentEvaluation<HTMLElement, Value> {
    return new ParentEvaluation({ getParent: node => this.#getParent(node), rootValue, invalidValue, reduce });
  }

  #getParent(element: HTMLElement): HTMLElement | null | undefined {
    if (element.localName === 'nve-scene') return undefined;
    const referenced = this.#parents?.get(element);
    if (referenced === null || (referenced && referenced.closest('nve-scene') !== this.#scene)) return null;
    const parent = referenced ?? element.parentElement;
    return parent?.localName === 'nve-scene' ? undefined : (parent ?? undefined);
  }

  #compose(element: HTMLElement, parent: FrameMatrix | null): FrameMatrix | null {
    if (!parent) return null;
    const state = frameStates.get(element);
    if (!state) return isFrameTag(element.localName) ? null : parent;
    if (!state.valid || !state.constraintValid) return null;
    if (!state.transform) return parent;
    const world = multiplyPreciseMat4(parent, state.transform.localMatrix);
    return world.every(Number.isFinite) ? world : null;
  }
}

function localFrameIsValid(element: HTMLElement): boolean {
  const state = frameStates.get(element);
  return state
    ? state.valid && state.constraintValid
    : !isFrameTag(element.localName) && !hasFrameConstraintFailure(element);
}

function isFrameTag(name: string): boolean {
  return (
    name === 'nve-scene-frame' || name === 'nve-scene-joint' || name === 'nve-scene-model' || name === 'nve-scene-body'
  );
}

export function registerFrameState(frame: HTMLElement): void {
  const state: FrameState = { constraintValid: true, transform: null, valid: true };
  frameStates.set(frame, state);
  invalidatePointCache(frame);
  bindFrameConstraints(frame, state);
}

export function isFrameStateRegistered(frame: HTMLElement): boolean {
  return frameStates.has(frame);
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
  if (state.transform !== null || !state.valid) applyFrameTransform(frame, state, null);
}

function applyFrameTransform(frame: HTMLElement, state: FrameState, transform: FrameTransform | null): void {
  const validityChanged = !state.valid;
  state.transform = transform;
  state.valid = true;
  invalidatePointCache(frame);
  notifyOwningScene(frame, validityChanged ? 'frame-validity' : 'render');
}

export function invalidateFrameTransform(frame: HTMLElement): void {
  const state = frameStates.require(frame);
  if (!state.valid) return;
  state.valid = false;
  invalidatePointCache(frame);
  notifyOwningScene(frame, 'frame-validity');
}

export function getFramePose(frame: HTMLElement): ScenePose {
  const state = frameStates.require(frame);
  if (!state.valid) throw new DOMException('The frame has an invalid pose.', 'InvalidStateError');
  return state.transform ? cloneFrameTransform(state.transform) : { orientation: [0, 0, 0, 1], position: [0, 0, 0] };
}

/** Returns false when a frame in the owning-scene chain lacks state or has an invalid transform. */
export function isFrameChainValid(element: HTMLElement): boolean {
  return new FrameEvaluation().isValid(element);
}

export function getFrameWorldMatrix(frame: HTMLElement): Mat4 {
  return new Float32Array(getFrameWorldMatrixPrecise(frame));
}

/** Resolves the world matrix without truncating translations to GPU precision. */
export function getFrameWorldMatrixPrecise(frame: HTMLElement): FrameMatrix {
  const matrix = new FrameEvaluation().getWorldMatrix(frame);
  if (!matrix) {
    throw new DOMException('The frame or one of its ancestors has an invalid transform.', 'InvalidStateError');
  }
  return matrix;
}

export function getNamedSceneFrame(
  scene: HTMLElement,
  name: string,
  context: HTMLElement = scene
): HTMLElement | undefined {
  const frame = getNamedFrameElement(scene, name, context);
  return frame && isFrameChainValid(frame) ? frame : undefined;
}

/** Returns a registry target even while its transform is invalid, for dependency subscriptions. */
function getNamedFrameElement(scene: HTMLElement, name: string, context: HTMLElement): HTMLElement | undefined {
  const target = resolveFrameName(scene, name, context);
  return target &&
    target.localName !== 'nve-scene-joint' &&
    target.closest('nve-scene') === scene &&
    isFrameStateRegistered(target)
    ? target
    : undefined;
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

function cloneFrameTransform(transform: ScenePose): ScenePose {
  return {
    position: [...transform.position],
    orientation: [...transform.orientation]
  };
}

const frameReferences = new WeakMap<HTMLElement, string | null>();
interface SceneFrameReferences {
  readonly parents: ReadonlyMap<HTMLElement, HTMLElement | null>;
  readonly authoredParents: ReadonlyMap<HTMLElement, HTMLElement | null>;
  readonly references: ReadonlyMap<HTMLElement, string>;
}
const sceneReferences = new WeakMap<HTMLElement, SceneFrameReferences>();

export function getFrameReference(element: HTMLElement): string | null {
  const reference = frameReferences.get(element);
  if (reference !== undefined) return reference;
  return typeof element.getAttribute === 'function' ? element.getAttribute('frame') : null;
}

export function setFrameReference(element: HTMLElement, value: string | null): void {
  if (value !== null && typeof value !== 'string') throw new TypeError('Frame reference must be a name or null.');
  if (frameReferences.get(element) === value) return;
  frameReferences.set(element, value);
  notifyOwningScene(element, 'composition');
}

export function hasSceneFrameReferences(scene: HTMLElement): boolean {
  return sceneReferences.has(scene);
}

/** Captures parent relationships and checks cycles only when the registry topology changes. */
export function resolveSceneFrameReferences(
  scene: HTMLElement,
  frames: readonly HTMLElement[],
  layers: readonly HTMLElement[]
): void {
  const elements = [...new Set([...frames, ...layers])];
  const references = captureReferences(elements);
  const connections = captureJointConnections(scene, frames.filter(isFrameStateRegistered));
  const previous = sceneReferences.get(scene);
  if (references.size > 0 || connections.parents.size > 0) {
    const authoredParents = captureReferenceParents(scene, elements, references);
    for (const [element, parent] of connections.parents) authoredParents.set(element, parent);
    const parents =
      previous && sameParents(authoredParents, previous.authoredParents)
        ? previous.parents
        : checkedReferenceParents(authoredParents);
    commitSceneFrameReferences(scene, { parents, authoredParents, references });
    reportJointConnections(connections, parents);
  } else {
    commitSceneFrameReferences(scene);
  }
  updateReferenceErrors(previous?.references, references);
}

function commitSceneFrameReferences(scene: HTMLElement, next?: SceneFrameReferences): void {
  if (next) sceneReferences.set(scene, next);
  else sceneReferences.delete(scene);
  // A diagnostic listener can read points while we resolve the new parents.
  invalidatePointCache(scene);
}

function captureReferences(elements: readonly HTMLElement[]): Map<HTMLElement, string> {
  const references = new Map<HTMLElement, string>();
  for (const element of elements) {
    const name = getFrameReference(element)?.trim();
    if (name) references.set(element, name);
  }
  return references;
}

function captureReferenceParents(
  scene: HTMLElement,
  elements: readonly HTMLElement[],
  references: ReadonlyMap<HTMLElement, string>
): Map<HTMLElement, HTMLElement | null> {
  const parents = new Map<HTMLElement, HTMLElement | null>();
  for (const element of elements) {
    const reference = references.get(element);
    parents.set(
      element,
      reference ? (getNamedFrameElement(scene, reference, element) ?? null) : nearestFrameParent(element, scene)
    );
  }
  return parents;
}

function updateReferenceErrors(
  previous: ReadonlyMap<HTMLElement, string> | undefined,
  references: ReadonlyMap<HTMLElement, string>
): void {
  for (const element of previous?.keys() ?? []) {
    if (!references.has(element)) updateReferenceError(element, false);
  }
  const evaluation = new FrameEvaluation();
  for (const element of references.keys()) updateReferenceError(element, !evaluation.isValid(element));
}

function nearestFrameParent(element: HTMLElement, scene: HTMLElement): HTMLElement {
  const parent = element.parentElement?.closest<HTMLElement>('nve-scene-frame, nve-scene-model, nve-scene-body');
  return parent?.closest('nve-scene') === scene ? parent : scene;
}

function sameParents(
  next: ReadonlyMap<HTMLElement, HTMLElement | null>,
  previous: ReadonlyMap<HTMLElement, HTMLElement | null>
): boolean {
  if (previous.size !== next.size) return false;
  for (const [element, parent] of next) if (previous.get(element) !== parent) return false;
  return true;
}

function checkedReferenceParents(
  authored: ReadonlyMap<HTMLElement, HTMLElement | null>
): ReadonlyMap<HTMLElement, HTMLElement | null> {
  const parents = new Map(authored);
  for (const cycle of findParentCycles(authored)) {
    for (const element of cycle) parents.set(element, null);
  }
  return parents;
}

function updateReferenceError(element: HTMLElement, active: boolean): void {
  diagnosticReporterService.update(element, FRAME_UNRESOLVED, {
    active,
    message: 'The frame reference must resolve to one uniquely named valid frame in this scene without a cycle.'
  });
}
