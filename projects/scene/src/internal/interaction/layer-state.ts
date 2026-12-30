// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../composition/scene/notifications.js';
import { bindSceneAccessor, type ScenePropertyHost } from '../dom/bind-accessor.js';
import { Registration } from '../structures/registration.js';

const states = new Registration<ScenePropertyHost, { interactive: boolean }>('Interactive layer is not registered.');

/** Registers shared pointer-interaction state for a Scene layer host. */
export function registerInteractiveLayer(layer: ScenePropertyHost): void {
  states.set(layer, { interactive: false });
}

/** Returns whether a registered layer enables automatic pointer interaction. */
export const getLayerInteractive = states.select('interactive');

/** Updates automatic pointer interaction for a registered layer. */
export function setLayerInteractive(layer: ScenePropertyHost, value: boolean): void {
  const state = states.require(layer);
  const previous = state.interactive;
  if (value === previous) return;
  state.interactive = value;
  notifyOwningScene(layer);
  layer.requestUpdate('interactive', previous);
}

export const sceneInteractive = bindSceneAccessor<'interactive', boolean>(getLayerInteractive, setLayerInteractive);
