// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { findParentCycles } from '../../algorithms/parent-graph.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { bindSceneAccessor } from '../../dom/bind-accessor.js';
import { identityPreciseMat4, multiplyPreciseMat4 } from '../../math/mat4.js';
import type { Mat4 } from '../../math/types.js';
import { ParentEvaluation } from '../../structures/parent-evaluation.js';
import { captureJointConnections, reportJointConnections } from '../joint/connections.js';
import { notifyOwningScene } from '../scene/notifications.js';
import { getLocalFrameState, localFrameIsValid, isFrameStateRegistered, type FrameMatrix } from './local-state.js';
import { getLocalOpacity } from './opacity.js';
import { invalidatePointCache } from './point-cache.js';
import { resolveFrameName } from './registry.js';

const frameTags = new Set(['nve-scene-frame', 'nve-scene-joint', 'nve-scene-model', 'nve-scene-body']);
export const FRAME_SELECTOR = [...frameTags].join(', ');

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
      (ancestor, valid) =>
        valid &&
        (ancestor.localName === 'nve-scene' || (localFrameIsValid(ancestor) ?? !frameTags.has(ancestor.localName)))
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
    const state = getLocalFrameState(element);
    if (!state) return frameTags.has(element.localName) ? null : parent;
    if (state.transform === undefined || state.failures) return null;
    if (!state.transform) return parent;
    const world = multiplyPreciseMat4(parent, state.transform.localMatrix);
    return world.every(Number.isFinite) ? world : null;
  }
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
  const elements = new Set([...frames, ...layers]);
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

function captureReferences(elements: Iterable<HTMLElement>): Map<HTMLElement, string> {
  const references = new Map<HTMLElement, string>();
  for (const element of elements) {
    const name = getFrameReference(element)?.trim();
    if (name) references.set(element, name);
  }
  return references;
}

function captureReferenceParents(
  scene: HTMLElement,
  elements: Iterable<HTMLElement>,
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
  const cycles = findParentCycles(authored);
  if (cycles.length === 0) return authored;
  const parents = new Map(authored);
  for (const cycle of cycles) {
    for (const element of cycle) parents.set(element, null);
  }
  return parents;
}

function updateReferenceError(element: HTMLElement, active: boolean): void {
  reportError(
    element,
    'frame-unresolved',
    active && 'The frame reference must resolve to one uniquely named valid frame in this scene without a cycle.'
  );
}

export const sceneFrameReference = bindSceneAccessor<'frame', string | null>(getFrameReference, setFrameReference);

export const sceneLayerFrameReference = bindSceneAccessor<'frame', string | null>(getFrameReference, (layer, name) => {
  const previous = layer.frame;
  setFrameReference(layer, name);
  layer.requestUpdate('frame', previous);
});
