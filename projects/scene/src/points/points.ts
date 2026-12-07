// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { StreamingLayerElement } from '../internal/layers/streaming/layer-element.js';
import { POINT } from '../internal/records/layouts/built-ins.js';
import { normalizePointSizeUnit, type PointSizeUnit } from '../internal/layers/points/data.js';
import type { PointSource } from '../internal/layers/points/buffer.js';
import { createPositiveFiniteNumberConverter } from '../internal/dom/attribute-converters.js';
import styles from '../internal/dom/host.css?inline';

const sizeUnitConverter = { fromAttribute: normalizePointSizeUnit };

/**
 * @element nve-scene-points
 * @description Renders streamed square points from nve.point records. Choose pixel sizing to keep points readable as the camera moves
 * or world sizing to represent a scene distance.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/points
 * @stable false
 */
export class ScenePoints extends StreamingLayerElement<PointSource> {
  static styles = useStyles([styles]);

  static readonly layout = POINT;

  static readonly metadata = {
    tag: 'nve-scene-points',
    version: '0.0.0'
  };

  /** Uniform point size in the selected size unit. */
  @property({ converter: createPositiveFiniteNumberConverter(3) }) size = 3;

  /**
   * Unit used by size. Default pixel keeps point clouds and markers readable in CSS
   * pixels as the camera moves. Use world when size represents a scene distance that
   * should scale with camera projection.
   */
  @property({ attribute: 'size-unit', converter: sizeUnitConverter })
  sizeUnit: PointSizeUnit = 'pixel';

  constructor() {
    super('point', POINT);
  }
}
