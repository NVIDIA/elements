// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { SphereBuffer, type SphereInit, type SphereSource } from '../internal/layers/markers/semantic-buffer.js';

/**
 * @element nve-scene-spheres
 * @description Renders fixed-geometry spheres from semantic source records.
 * SphereBuffer and JSON source records default position to origin, orientation to identity,
 * and size to [1, 1, 1]. Size gives full local X/Y/Z diameters.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/spheres
 * @stable false
 */
export class SceneSpheres extends MarkerLayerElement<SphereSource, SphereInit> {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-spheres',
    version: '0.0.0'
  };

  constructor() {
    super('sphere', { create: records => new SphereBuffer({ records }), kind: 'sphere' });
  }
}

export { SphereBuffer };
export type { Sphere, SphereInit, SphereSource } from '../internal/layers/markers/semantic-buffer.js';
