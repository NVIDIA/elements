// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../composition/scene/notifications.js';
import { reportWarning } from '../diagnostics/reporter.service.js';
import { bindSceneAccessor, type ScenePropertyHost } from '../dom/bind-accessor.js';
import { Registration } from '../structures/registration.js';
import { assertSceneFeatureId, type SceneFeatureIdSnapshot } from './feature-ids.js';

const INVALID_FEATURE_ID = Symbol('invalid-feature-id');
type ScalarFeatureId = Extract<SceneFeatureIdSnapshot, { kind: 'scalar' }>;
const states = new Registration<object, { snapshot?: ScalarFeatureId }>(
  'Object is not a registered feature ID source.'
);

const converter = {
  fromAttribute(value: string | null): number | undefined {
    if (value === null) return undefined;
    const source = value.trim();
    const parsed = Number(source);
    return /^\d+$/.test(source) && parsed <= 0xffffffff ? parsed : (INVALID_FEATURE_ID as unknown as number);
  }
};

export function getElementFeatureId(element: object): number | undefined {
  return states.require(element).snapshot?.value;
}

export function getElementFeatureIdSnapshot(element: HTMLElement): ScalarFeatureId | undefined {
  return states.get(element)?.snapshot;
}

export function setElementFeatureId(element: ScenePropertyHost, value: number | undefined): void {
  const state = states.require(element);
  const previous = state.snapshot?.value;
  const invalidAttribute = (value as unknown) === INVALID_FEATURE_ID;
  if (!invalidAttribute && value !== undefined) assertSceneFeatureId(value);
  const next = invalidAttribute ? undefined : value;
  reportWarning(
    element,
    'feature-id-map-invalid',
    invalidAttribute && 'Feature ID attributes must contain an unsigned 32-bit integer.'
  );
  if (next === previous) return;
  state.snapshot = next === undefined ? undefined : Object.freeze({ kind: 'scalar', value: next });
  notifyOwningScene(element, 'identity');
  element.requestUpdate('featureId', previous);
}

export function updateElementFeatureIdInactive(element: HTMLElement, inactive: boolean): void {
  reportWarning(
    element,
    'feature-id-inactive',
    inactive && 'The feature ID is inactive while source records define the pick targets.'
  );
}

export const featureId = {
  converter,
  register: (element: HTMLElement) => states.set(element, {}),
  accessor: bindSceneAccessor<'featureId', number | undefined>(getElementFeatureId, setElementFeatureId)
};
