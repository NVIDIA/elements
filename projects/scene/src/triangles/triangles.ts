// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { StreamingLayerElement } from '../internal/layers/streaming/layer-element.js';
import type { TriangleVertexSource } from '../internal/layers/triangles/buffer.js';
import { TRIANGLE_VERTEX } from '../internal/records/layouts/built-ins.js';

/**
 * @element nve-scene-triangles
 * @description Renders unlit triangles from nve.triangle-vertex records. Publish ranges to update frequently changing overlays.
 * Picking reports the hit triangle. Use nve-scene-mesh for persistent lit, textured, or instanced geometry.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/triangles
 * @stable false
 */
export class SceneTriangles extends StreamingLayerElement<TriangleVertexSource> {
  static styles = createSceneHostStyles();

  static readonly layout = TRIANGLE_VERTEX;

  static readonly metadata = {
    tag: 'nve-scene-triangles',
    version: '0.0.0'
  };

  constructor() {
    super({ kind: 'triangle', layout: TRIANGLE_VERTEX, countDivisor: 3 });
  }
}
