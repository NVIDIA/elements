// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { getLocalOpacity, opacityConverter, setLocalOpacity } from '../internal/composition/frame/opacity.js';
import { getFrameReference, setFrameReference } from '../internal/composition/frame/state.js';
import { createPositiveFiniteNumberConverter } from '../internal/dom/attribute-converters.js';
import { registerStreamingLayer, setStreamingLayerSource } from '../internal/layers/streaming/layer-state.js';
import { LINE_VERTEX } from '../internal/records/layouts/built-ins.js';
import { createAxesVertices, type SceneAxesDirection } from './utils.js';
import styles from '../internal/dom/host.css?inline';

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
export class SceneAxes extends LitElement {
  /**
   * Multiplies source alpha along the resolved frame chain. Defaults to 1.
   * Finite values clamp to [0, 1]. Invalid values restore 1. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  get opacity(): number {
    return getLocalOpacity(this);
  }

  set opacity(value: number) {
    setLocalOpacity(this, value);
  }

  /** Names the owning coordinate frame; an omitted value uses DOM ancestry. */
  @property({ type: String })
  get frame(): string | null {
    return getFrameReference(this);
  }

  set frame(value: string | null) {
    const previous = this.frame;
    setFrameReference(this, value);
    this.requestUpdate('frame', previous);
  }

  static styles = useStyles([styles]);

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
    registerStreamingLayer(this, {
      kind: 'line',
      layout: LINE_VERTEX,
      pickable: false,
      topology: 'segments',
      widthUnit: 'pixel'
    });
    this.#replaceVertices();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('direction') || changed.has('length') || changed.has('width')) {
      this.#replaceVertices();
    }
  }

  #replaceVertices(): void {
    const source = createAxesVertices({ direction: this.direction, length: this.length, width: this.width });
    setStreamingLayerSource(this, source);
  }
}
