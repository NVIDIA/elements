// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { PyramidBuffer, type PyramidInit, type PyramidSource } from '../internal/layers/markers/semantic-buffer.js';

/**
 * @element nve-scene-pyramids
 * @description Renders fixed-geometry square pyramids from semantic source records.
 * PyramidBuffer and JSON source records default position to origin, orientation to identity,
 * and size to [1, 1, 1]. Size gives full local base width, base depth, and height.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/pyramids
 * @stable false
 */
export class ScenePyramids extends MarkerLayerElement<PyramidSource, PyramidInit> {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-pyramids',
    version: '0.0.0'
  };

  constructor() {
    super('pyramid', { create: records => new PyramidBuffer({ records }), kind: 'pyramid' });
  }
}

export { PyramidBuffer };
export type { Pyramid, PyramidInit, PyramidSource } from '../internal/layers/markers/semantic-buffer.js';
