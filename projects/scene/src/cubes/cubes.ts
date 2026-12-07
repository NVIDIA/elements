// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { MARKER } from '../internal/records/layouts/built-ins.js';
import { CubeBuffer, type Cube, type CubeInit, type CubeSource } from '../internal/layers/markers/semantic-buffer.js';
import styles from '../internal/dom/host.css?inline';

/**
 * @element nve-scene-cubes
 * @description Renders fixed-geometry cubes from packed or JSON records. Each record controls position, orientation, size, and color.
 * An independent outline color keeps edges visible through overlapping translucent faces.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/cubes
 * @stable false
 */
export class SceneCubes extends MarkerLayerElement<CubeSource, CubeInit> {
  static styles = useStyles([styles]);

  static readonly layout = MARKER;

  static readonly metadata = {
    tag: 'nve-scene-cubes',
    version: '0.0.0'
  };

  constructor() {
    super('cube', { create: records => new CubeBuffer({ records }), kind: 'cube' });
  }
}

export { CubeBuffer };
export type { Cube, CubeInit, CubeSource };
