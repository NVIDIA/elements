// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { captureLayerSource, type PackedPublicationState } from '../../records/packed-source-publication.js';
import type { Registration } from '../../structures/registration.js';
import type { VertexStreamBuffer } from '../streaming/vertex-stream.js';

/** Keep source replacement and independent count limits identical across all vertex layouts. */
export function vertexLayerControls<State extends PackedPublicationState & { buffer: VertexStreamBuffer }, Data>(
  capture: (layer: HTMLElement, mode: 'read' | 'take') => Data,
  layers: { states: Registration<HTMLElement, State>; changed: (layer: HTMLElement, state: State) => void },
  hooks: { check: (state: State, source: State['source']) => void; replaced?: (state: State) => void }
) {
  const { states, changed } = layers;
  return {
    ...states.readers(capture),
    getSource: states.select('source'),
    setSource: (layer: HTMLElement, source: State['source']) => {
      const state = states.require(layer);
      hooks.check(state, source);
      captureLayerSource(state, source, hooks.replaced);
      changed(layer, state);
    },
    getCount: (layer: HTMLElement) => states.require(layer).buffer.count,
    setCount(layer: HTMLElement, count: number | undefined) {
      const state = states.require(layer);
      state.buffer.setCount(count);
      changed(layer, state);
    }
  };
}
