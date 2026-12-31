// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { reportWarning } from '../../diagnostics/reporter.service.js';
import { notifyFrameStateChange, reportFrameConstraint } from './local-state.js';

type NameKind = 'frame' | 'joint';
type Scopes = Map<HTMLElement, Map<string, HTMLElement | null>>;
type NameQuery = { readonly path: readonly string[]; readonly kind: NameKind };

interface Registry {
  readonly names: Record<NameKind, Scopes>;
  readonly elements: readonly HTMLElement[];
  readonly anonymous: readonly HTMLElement[];
  readonly addressed: Set<HTMLElement>;
}
const registries = new WeakMap<HTMLElement, Registry>();

export function getElementName(element: HTMLElement): string {
  const name: unknown = Reflect.get(element, 'name');
  return (typeof name === 'string' ? name : (element.getAttribute('name') ?? '')).trim();
}

/** Records a valid local name. A null entry marks a duplicate. */
export function addScopedName<T extends HTMLElement>(names: Map<string, T | null>, element: T): void {
  const name = getElementName(element);
  if (name && !name.includes('/')) names.set(name, names.has(name) ? null : element);
}

/** The model itself belongs to its parent scope; its members belong to the model. */
export function getNameScope(element: HTMLElement, scene: HTMLElement): HTMLElement {
  if (element === scene) return scene;
  const model = element.parentElement?.closest<HTMLElement>('nve-scene-model');
  return model?.closest('nve-scene') === scene ? model : scene;
}

export function updateFrameRegistry(
  scene: HTMLElement,
  elements: readonly HTMLElement[],
  referrers: readonly HTMLElement[]
): void {
  const previous = registries.get(scene);
  const registry = collectRegistry(scene, elements);
  registries.set(scene, registry);
  updateRegistryNames(scene, registry, previous);
  updateAnonymousNames(scene, registry, referrers);
}

function updateRegistryNames(scene: HTMLElement, registry: Registry, previous?: Registry): void {
  const members = new Set(registry.elements);
  for (const element of previous?.elements ?? []) {
    if (!members.has(element)) updateNameDiagnostics(element, false, false);
  }
  for (const element of registry.elements) {
    const name = getElementName(element);
    const scopes = registry.names[getNameKind(element)];
    const duplicate = scopes.get(getNameScope(element, scene))?.get(name) === null;
    updateNameDiagnostics(element, name.includes('/'), Boolean(name && duplicate));
  }
}

function updateAnonymousNames(scene: HTMLElement, registry: Registry, referrers: readonly HTMLElement[]): void {
  for (const referrer of referrers) {
    for (const property of ['frame', 'mimic']) {
      const reference: unknown = Reflect.get(referrer, property);
      if (typeof reference !== 'string' || !reference.includes('/')) continue;
      const resolve = property === 'mimic' ? resolveJointName : resolveFrameName;
      resolve(scene, reference, referrer);
    }
  }
  for (const model of registry.elements.filter(element => element.localName === 'nve-scene-model')) {
    updateAnonymousModelName(model, registry.addressed.has(model));
  }
}

function collectRegistry(scene: HTMLElement, elements: readonly HTMLElement[]): Registry {
  const scopes: Record<NameKind, Scopes> = { frame: new Map(), joint: new Map() };
  for (const element of elements) {
    const namespace = scopes[getNameKind(element)];
    const scope = getNameScope(element, scene);
    let names = namespace.get(scope);
    if (!names) {
      names = new Map();
      namespace.set(scope, names);
    }
    addScopedName(names, element);
  }
  const anonymous = elements.filter(element => element.localName === 'nve-scene-model' && !getElementName(element));
  return { names: scopes, elements, anonymous, addressed: new Set() };
}

function getNameKind(element: HTMLElement): NameKind {
  return element.localName === 'nve-scene-joint' ? 'joint' : 'frame';
}

/** Resolves lexical names first, then walks explicitly qualified model scopes. Duplicates shadow outer names. */
export const resolveFrameName = createNameResolver('frame');

export const resolveJointName = createNameResolver('joint');

/** Reads one local frame name; null distinguishes an ambiguous name from a missing name. */
export function getScopedFrameName(
  scene: HTMLElement,
  name: string,
  context: HTMLElement
): HTMLElement | null | undefined {
  return registries.get(scene)?.names.frame.get(getNameScope(context, scene))?.get(name);
}

function createNameResolver(kind: NameKind) {
  return (scene: HTMLElement, name: string, context = scene): HTMLElement | undefined => {
    const registry = registries.get(scene);
    if (!registry) return undefined;
    const [first, ...path] = name.split('/').map(segment => segment.trim());
    const query = { path, kind };
    if (!first || path.some(segment => !segment)) return unresolvedQualified(registry, query, context);
    const scopes = registry.names[path.length ? 'frame' : kind];
    let scope = getNameScope(context, scene);
    for (;;) {
      const target = scopes.get(scope)?.get(first);
      if (target !== undefined) return descendScopes(registry, target, query);
      if (scope === scene) return unresolvedQualified(registry, query, context);
      scope = getNameScope(scope, scene);
    }
  };
}

function descendScopes(
  registry: Registry,
  initial: HTMLElement | null | undefined,
  { path, kind }: NameQuery
): HTMLElement | undefined {
  let target = initial;
  for (const [index, segment] of path.entries()) {
    if (!target || target.localName !== 'nve-scene-model') return undefined;
    const scopes = registry.names[index === path.length - 1 ? kind : 'frame'];
    target = scopes.get(target)?.get(segment);
  }
  return target ?? undefined;
}

function unresolvedQualified(registry: Registry, query: NameQuery, context: HTMLElement): undefined {
  if (!query.path.length) return undefined;
  const candidates = registry.anonymous.filter(
    model => !model.contains(context) && descendScopes(registry, model, query)
  );
  const [model] = candidates;
  if (!model || candidates.length !== 1) return undefined;
  registry.addressed.add(model);
  updateAnonymousModelName(model, true);
  return undefined;
}

function updateAnonymousModelName(model: HTMLElement, active: boolean): void {
  reportFrameConstraint(model, 'model-name', active && 'A model addressed by a qualified reference must have a name.');
}

/** Bare-name validity also applies before a scene or GPU registry exists. */
export function validateFrameName(element: HTMLElement): void {
  updateBareNameDiagnostic(element, getElementName(element).includes('/'));
}

export function updateFrameName(element: HTMLElement): void {
  validateFrameName(element);
  notifyFrameStateChange(element);
}

function updateNameDiagnostics(element: HTMLElement, invalid: boolean, duplicate: boolean): void {
  updateBareNameDiagnostic(element, invalid);
  reportWarning(
    element,
    'frame-name-duplicate',
    duplicate && `More than one scene element in this scope uses the name "${getElementName(element)}".`
  );
}

function updateBareNameDiagnostic(element: HTMLElement, invalid: boolean): void {
  reportFrameConstraint(element, 'frame-name', invalid && 'Bare scene names must not contain the scope separator /.');
}
