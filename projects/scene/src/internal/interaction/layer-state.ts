// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../composition/scene/notifications.js';
import { Registration } from '../structures/registration.js';

interface InteractiveLayerHost extends HTMLElement {
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

const states = new Registration<InteractiveLayerHost, { interactive: boolean }>('Interactive layer is not registered.');

/** Registers shared pointer-interaction state for a Scene layer host. */
export function registerInteractiveLayer(layer: InteractiveLayerHost): void {
  states.set(layer, { interactive: false });
}

/** Returns whether a registered layer enables automatic pointer interaction. */
export function getLayerInteractive(layer: InteractiveLayerHost): boolean {
  return states.require(layer).interactive;
}

/** Updates automatic pointer interaction for a registered layer. */
export function setLayerInteractive(layer: InteractiveLayerHost, value: boolean): void {
  const state = states.require(layer);
  const previous = state.interactive;
  if (value === previous) return;
  state.interactive = value;
  notifyOwningScene(layer);
  layer.requestUpdate('interactive', previous);
}
