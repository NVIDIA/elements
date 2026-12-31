// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import type { LineVertexSource } from '../internal/layers/lines/buffer.js';
import {
  normalizeLineTopology,
  normalizeLineWidthUnit,
  type LineTopology,
  type LineWidthUnit
} from '../internal/layers/lines/data.js';
import { StreamingLayerElement } from '../internal/layers/streaming/layer-element.js';
import { lineTopology, lineWidthUnit } from '../internal/layers/streaming/layer-state.js';
import { LINE_VERTEX } from '../internal/records/layouts/built-ins.js';

const topologyConverter = { fromAttribute: normalizeLineTopology };
const widthUnitConverter = { fromAttribute: normalizeLineWidthUnit };

/**
 * @element nve-scene-lines
 * @description Renders streamed paths from nve.line-vertex records. Choose pixel widths for consistent screen thickness or world widths
 * that scale with the camera projection.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/lines
 * @stable false
 */
export class SceneLines extends StreamingLayerElement<LineVertexSource> {
  static styles = createSceneHostStyles();

  static readonly layout = LINE_VERTEX;

  static readonly metadata = {
    tag: 'nve-scene-lines',
    version: '0.0.0'
  };

  /** Vertex connectivity used to form line segments. */
  @property({ converter: topologyConverter })
  @lineTopology()
  accessor topology!: LineTopology;

  /** Unit used by record width, dash, and gap values. Defaults to world units. */
  @property({ attribute: 'width-unit', converter: widthUnitConverter })
  @lineWidthUnit()
  accessor widthUnit!: LineWidthUnit;

  constructor() {
    super({ kind: 'line', layout: LINE_VERTEX });
  }
}
