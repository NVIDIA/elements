// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { MARKER } from '../internal/records/layouts/built-ins.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import {
  ArrowBuffer,
  type Arrow,
  type ArrowInit,
  type ArrowSource
} from '../internal/layers/markers/semantic-buffer.js';
import styles from '../internal/dom/host.css?inline';

/**
 * @element nve-scene-arrows
 * @description Renders fixed-geometry arrows using origin, vector, and shaft diameter records. The shaft occupies 80% of the vector length.
 * The head occupies the remaining 20% and has twice the shaft diameter.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/arrows
 * @stable false
 */
export class SceneArrows extends MarkerLayerElement<ArrowSource, ArrowInit> {
  static styles = useStyles([styles]);

  static readonly layout = MARKER;

  static readonly metadata = {
    tag: 'nve-scene-arrows',
    version: '0.0.0'
  };

  constructor() {
    super('arrow', { create: records => new ArrowBuffer({ records }), kind: 'arrow' });
  }
}

export { ArrowBuffer };
export type { Arrow, ArrowInit, ArrowSource };
