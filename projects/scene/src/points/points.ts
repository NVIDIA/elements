// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { StreamingLayerElement } from '../internal/layers/streaming/layer-element.js';
import { POINT } from '../internal/records/layouts/built-ins.js';
import { normalizePointSizeUnit, type PointSizeUnit } from '../internal/layers/points/data.js';
import { PointBuffer, type PointSource } from '../internal/layers/points/buffer.js';
import {
  preparePlanarPoints,
  publishPlanarPoints,
  type PreparedPlanarPublication
} from '../internal/layers/streaming/layer-state.js';
import type { PlanarPoints } from '../internal/layers/streaming/vertex-stream.js';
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

  /**
   * Writes three XYZ floats and four RGBA bytes per active PointBuffer record and
   * publishes this layer synchronously. Set the source count before calling.
   * Use separate input storage and reuse it on return.
   * Like mutableBytes, this disables prepared source caching. Invalid coordinates
   * remain in the buffer. The layer retains its last snapshot until a valid publication.
   * Use publish() for partial edits.
   */
  publishPlanar(positions: Float32Array, colors: Uint8Array): void {
    const source = this.#getPlanarSource(positions, colors);
    publishPlanarPoints(this, source, createPlanarViews(positions, colors));
  }

  /**
   * Copies one upcoming nonempty PointBuffer cloud with all points opaque or all translucent.
   * Set the source count first and provide one position and color per active point.
   * Reuse inputs on success. For undefined, use publishPlanar() at release. Both methods
   * throw for invalid types, lengths, or aliased storage. Call cancel() to discard.
   * The handle's publish() succeeds once and returns false for stale or canceled work.
   */
  preparePlanar(positions: Float32Array, colors: Uint8Array): PreparedPlanarPublication | undefined {
    const source = this.#getPlanarSource(positions, colors);
    return preparePlanarPoints(this, source, createPlanarViews(positions, colors));
  }

  #getPlanarSource(positions: Float32Array, colors: Uint8Array): PointBuffer {
    const source = this.source;
    if (!(source instanceof PointBuffer)) throw new TypeError('Planar publication requires a PointBuffer source.');
    if (!(positions instanceof Float32Array) || !(colors instanceof Uint8Array)) {
      throw new TypeError('Expected Float32Array positions and Uint8Array colors.');
    }
    if (positions.length !== source.count * 3 || colors.length !== source.count * 4) {
      throw new RangeError('Provide one XYZ position and RGBA color per active point.');
    }
    return source;
  }
}

function createPlanarViews(positions: Float32Array, colors: Uint8Array): PlanarPoints {
  return {
    xyz: new DataView(positions.buffer, positions.byteOffset, positions.byteLength),
    rgba: new DataView(colors.buffer, colors.byteOffset, colors.byteLength)
  };
}
