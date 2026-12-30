// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { createPositiveFiniteNumberConverter } from '../internal/dom/attribute-converters.js';
import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { FramedElement } from '../internal/layers/layer-element.js';
import { REFERENCE_LINES } from '../internal/layers/lines/data.js';
import { registerStreamingLayer, streamingLayers } from '../internal/layers/streaming/layer-state.js';
import { createAxesVertices, type SceneAxesDirection } from './utils.js';

const DEFAULT_LENGTH = 1;
const DEFAULT_DIRECTION: SceneAxesDirection = 'positive';
const DEFAULT_WIDTH = 2;

/**
 * @element nve-scene-axes
 * @description Renders the local X, Y, and Z basis as fixed-color reference lines. Reference a named frame to show its orientation in the scene.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/axes
 * @stable false
 */
export class SceneAxes extends FramedElement {
  static styles = createSceneHostStyles();

  static readonly metadata = {
    tag: 'nve-scene-axes',
    version: '0.0.0'
  };

  /** Chooses whether each axis extends positively or in both signed directions. */
  @property({
    converter: {
      fromAttribute: (value: unknown) => {
        return value === 'bidirectional' ? value : DEFAULT_DIRECTION;
      }
    }
  })
  direction: SceneAxesDirection = DEFAULT_DIRECTION;

  /** World-unit length from the origin to each rendered axis endpoint. */
  @property({ converter: createPositiveFiniteNumberConverter(DEFAULT_LENGTH) }) length = DEFAULT_LENGTH;

  /** Screen-space line width in CSS pixels. */
  @property({ converter: createPositiveFiniteNumberConverter(DEFAULT_WIDTH) }) width = DEFAULT_WIDTH;

  constructor() {
    super();
    registerStreamingLayer(this, REFERENCE_LINES);
    this.#replaceVertices();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('direction') || changed.has('length') || changed.has('width')) {
      this.#replaceVertices();
    }
  }

  #replaceVertices(): void {
    const source = createAxesVertices({ direction: this.direction, length: this.length, width: this.width });
    streamingLayers.setSource(this, source);
  }
}
