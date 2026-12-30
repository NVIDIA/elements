// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';

import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { featureId } from '../internal/interaction/element-feature-id.js';
import { MarkerBuffer, type MarkerInit, type MarkerSource } from '../internal/layers/markers/buffer.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { polygonLayers } from '../internal/layers/polygon/layer-state.js';
import type { PolygonGeometry } from '../internal/layers/polygon/types.js';

export type PolygonInstanceSource = MarkerSource;

/**
 * @element nve-scene-polygon
 * @description Renders a frame-local polygon with optional holes. Polygons default to unlit shading.
 * A MarkerBuffer supports retained instance updates, and a JSON source supports static placements.
 * With no source, the polygon uses one identity placement.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/polygon
 * @stable false
 */
export class ScenePolygon extends MarkerLayerElement<PolygonInstanceSource, MarkerInit> {
  static styles = createSceneHostStyles();
  static readonly metadata = { tag: 'nve-scene-polygon', version: '0.0.0' };

  #geometry: PolygonGeometry | null = null;

  /** Stable application identity returned when picking the uninstanced polygon. */
  @property({ attribute: 'feature-id', converter: featureId.converter })
  @featureId.accessor()
  accessor featureId!: number | undefined;

  /**
   * Atomic outer boundary and optional hole rings, rendered in local xy at z zero.
   * Accepts at most 16,384 input vertices across 1,365 rings, including the outer ring,
   * and at most 4,096 vertices after normalization. Checks input budgets before normalization.
   */
  @property({ type: Object })
  get geometry(): PolygonGeometry | null {
    return this.#geometry;
  }

  set geometry(value: PolygonGeometry | null) {
    if (typeof value === 'undefined') throw new TypeError('Polygon geometry must be an object or null.');
    const previous = this.#geometry;
    this.#geometry = value;
    polygonLayers.setGeometry(this, value);
    this.requestUpdate('geometry', previous);
  }

  /** CSS base color multiplied by each instance tint. */
  @property({ converter: polygonLayers.colorConverter })
  @polygonLayers.colorAccessor()
  accessor color!: string;

  constructor() {
    super('cube', { create: records => new MarkerBuffer({ records }), kind: 'marker', defaultShading: 'unlit' });
    featureId.register(this);
    polygonLayers.register(this);
  }
}
