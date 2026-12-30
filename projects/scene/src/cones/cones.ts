// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { ConeBuffer, type ConeInit, type ConeSource } from '../internal/layers/markers/semantic-buffer.js';

/**
 * @element nve-scene-cones
 * @description Renders fixed-geometry cones from semantic source records.
 * ConeBuffer and JSON source records default position to origin, orientation to identity,
 * and size to [1, 1, 1]. Size gives full local X/Y base diameters and Z height.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/cones
 * @stable false
 */
export class SceneCones extends MarkerLayerElement<ConeSource, ConeInit> {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-cones',
    version: '0.0.0'
  };

  constructor() {
    super('cone', { create: records => new ConeBuffer({ records }), kind: 'cone' });
  }
}

export { ConeBuffer };
export type { Cone, ConeInit, ConeSource } from '../internal/layers/markers/semantic-buffer.js';
