// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  createDistanceTransformWorkspace,
  squaredEuclideanDistanceTransform
} from '../../../math/distance-transform.js';

const DISTANCE_INFINITY = 1e20;

const FONT_SIZE = 48;
export const FONT_BUFFER = Math.ceil(FONT_SIZE / 16);

/** Reuses the atlas font, canvas and distance grids across glyphs. */
export function createGlyphRasterizer({ buffer = FONT_BUFFER, radius = Math.ceil(FONT_SIZE / 4), cutoff = 0.25 } = {}) {
  const size = FONT_SIZE + buffer * 4;
  const context = createRasterContext(size);
  const maximumFieldSize = size + buffer;
  const inner = new Float64Array(maximumFieldSize ** 2);
  const outer = new Float64Array(maximumFieldSize ** 2);
  const workspace = createDistanceTransformWorkspace(maximumFieldSize);
  return function rasterize(character: string) {
    const metrics = context.measureText(character);
    const top = Math.ceil(metrics.actualBoundingBoxAscent);
    const glyphWidth = Math.max(
      0,
      Math.min(size - buffer, Math.ceil(metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft))
    );
    const glyphHeight = Math.max(0, Math.min(size - buffer, top + Math.ceil(metrics.actualBoundingBoxDescent)));
    const width = glyphWidth + buffer * 2;
    const height = glyphHeight + buffer * 2;
    const data = new Uint8ClampedArray(width * height);
    if (glyphWidth && glyphHeight) {
      context.clearRect(0, 0, size, size);
      context.fillText(character, buffer, buffer + top);
      const pixels = context.getImageData(buffer, buffer, glyphWidth, glyphHeight).data;
      encode(data, width, pixels);
    }
    return { advance: metrics.width, data, height, top, width };
  };

  function encode(data: Uint8ClampedArray, width: number, pixels: Uint8ClampedArray): void {
    const height = data.length / width;
    outer.fill(DISTANCE_INFINITY, 0, data.length);
    inner.fill(0, 0, data.length);

    let alpha = 3;
    for (let y = buffer; y < height - buffer; y++) {
      for (let index = y * width + buffer; index < (y + 1) * width - buffer; index++, alpha += 4) {
        const coverage = Number(pixels[alpha]) / 255;
        const edge = 0.5 - coverage;
        if (coverage > 0) outer[index] = edge > 0 ? edge * edge : 0;
        inner[index] = coverage === 1 ? DISTANCE_INFINITY : edge < 0 ? edge * edge : 0;
      }
    }
    for (const distances of [outer, inner]) squaredEuclideanDistanceTransform({ distances, height, width, workspace });
    for (let index = 0; index < data.length; index++) {
      const signed = Math.sqrt(Number(outer[index])) - Math.sqrt(Number(inner[index]));
      data[index] = Math.round(255 - 255 * (signed / radius + cutoff));
    }
  }
}

function createRasterContext(size: number): CanvasRenderingContext2D {
  /* istanbul ignore if -- SSR imports the module, but only the browser renderer instantiates it. */
  if (typeof globalThis.document === 'undefined') {
    throw new Error('Canvas 2D is required to build the label font atlas.');
  }
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas 2D is required to build the label font atlas.');
  context.font = `${FONT_SIZE}px monospace`;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = 'black';
  return context;
}
