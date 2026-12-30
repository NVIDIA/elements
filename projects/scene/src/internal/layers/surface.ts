// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createCSSColorConverter, normalizeCSSColor, type CSSColor } from '../color/color.js';
import { sameRGBA } from '../color/rgba.js';
import type { RGBA } from '../color/types.js';
import { notifyOwningScene } from '../composition/scene/notifications.js';
import { bindSceneAccessor } from '../dom/bind-accessor.js';
import type { SceneShading } from '../rendering/lighting.js';
import type { Registration } from '../structures/registration.js';

export interface SurfaceState {
  observer?: MutationObserver;
  shading: SceneShading;
}

/** Share lifecycle and shading across surfaces while each layer validates its own children. */
export function surfaceControls<State extends SurfaceState>(
  states: Registration<HTMLElement, State>,
  validate: (layer: HTMLElement, state: State) => void,
  onMutation?: (layer: HTMLElement) => void
) {
  return {
    connect(layer: HTMLElement): void {
      const state = states.require(layer);
      state.observer?.disconnect();
      const observer = new MutationObserver(() => {
        validate(layer, state);
        if (state.observer === observer) onMutation?.(layer);
      });
      state.observer = observer;
      observer.observe(layer, { childList: true });
      validate(layer, state);
    },
    disconnect(layer: HTMLElement): void {
      const state = states.require(layer);
      state.observer?.disconnect();
      state.observer = undefined;
    },
    getShading: states.select('shading'),
    setShading(layer: HTMLElement, shading: SceneShading): void {
      const state = states.require(layer);
      if (state.shading === shading) return;
      state.shading = shading;
      notifyOwningScene(layer);
    }
  };
}

export interface SurfaceColorState {
  color: RGBA;
  colorSource?: string;
  version: number;
}

/** Keep the authored CSS spelling when two colors share the same RGBA value. */
export function surfaceColor<State extends SurfaceColorState>(
  states: Registration<HTMLElement, State>,
  fallback: CSSColor
) {
  function setColor(layer: HTMLElement, color: RGBA): void {
    const state = states.require(layer);
    if (sameRGBA(state.color, color)) return;
    state.color = color;
    state.version += 1;
    notifyOwningScene(layer);
  }
  return {
    setColor,
    colorConverter: createCSSColorConverter(fallback),
    colorAccessor: bindSceneAccessor<'color', string>(
      layer => states.require(layer).colorSource ?? fallback.source,
      (layer, value) => {
        const next = normalizeCSSColor(value, fallback);
        const state = states.require(layer);
        const previous = state.colorSource ?? fallback.source;
        if (next.source === previous) return;
        state.colorSource = next.source;
        setColor(layer, next.rgba);
        layer.requestUpdate('color', previous);
      }
    )
  };
}
