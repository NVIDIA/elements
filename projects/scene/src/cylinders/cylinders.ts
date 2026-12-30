// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { CylinderBuffer, type CylinderInit, type CylinderSource } from '../internal/layers/markers/semantic-buffer.js';

/**
 * @element nve-scene-cylinders
 * @description Renders fixed-geometry cylinders from semantic source records.
 * CylinderBuffer and JSON source records default position to origin, orientation to identity,
 * and size to [1, 1, 1]. Size gives full local X/Y base diameters and Z height.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/cylinders
 * @stable false
 */
export class SceneCylinders extends MarkerLayerElement<CylinderSource, CylinderInit> {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-cylinders',
    version: '0.0.0'
  };

  constructor() {
    super('cylinder', { create: records => new CylinderBuffer({ records }), kind: 'cylinder' });
  }
}

export { CylinderBuffer };
export type { Cylinder, CylinderInit, CylinderSource } from '../internal/layers/markers/semantic-buffer.js';
