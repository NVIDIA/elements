// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  createDistanceTransformWorkspace,
  type DistanceTransformWorkspace,
  squaredEuclideanDistanceTransform
} from '../../../math/distance-transform.js';

const DISTANCE_INFINITY = 1e20;

interface GlyphSDFRasterizerOptions {
  readonly buffer: number;
  readonly cutoff: number;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly radius: number;
}

interface RasterizedGlyphSDF {
  readonly advance: number;
  readonly data: Uint8ClampedArray;
  readonly height: number;
  readonly top: number;
  readonly width: number;
}

interface SignedDistanceFieldWorkspace {
  readonly inner: Float64Array;
  readonly outer: Float64Array;
  readonly transform: DistanceTransformWorkspace;
}

/** Rasterizes browser font glyphs into signed-distance fields for GPU sampling. */
export class GlyphSDFRasterizer {
  readonly #options: GlyphSDFRasterizerOptions;
  readonly #context: CanvasRenderingContext2D;
  readonly #size: number;
  readonly #workspace: SignedDistanceFieldWorkspace;

  constructor(options: GlyphSDFRasterizerOptions) {
    this.#options = { ...options };
    this.#size = Math.ceil(options.fontSize + options.buffer * 4);
    this.#context = createRasterContext(this.#size);
    this.#context.font = `${options.fontSize}px ${options.fontFamily}`;
    this.#context.textAlign = 'left';
    this.#context.textBaseline = 'alphabetic';
    this.#context.fillStyle = 'black';
    const maximumFieldSize = this.#size + options.buffer;
    this.#workspace = createWorkspace(maximumFieldSize);
  }

  rasterize(character: string): RasterizedGlyphSDF {
    const { buffer } = this.#options;
    const metrics = this.#context.measureText(character);
    const top = Math.ceil(metrics.actualBoundingBoxAscent);
    const glyphWidth = Math.max(
      0,
      Math.min(this.#size - buffer, Math.ceil(metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft))
    );
    const glyphHeight = Math.max(0, Math.min(this.#size - buffer, top + Math.ceil(metrics.actualBoundingBoxDescent)));
    const width = glyphWidth + buffer * 2;
    const height = glyphHeight + buffer * 2;
    const data = new Uint8ClampedArray(width * height);

    if (glyphWidth > 0 && glyphHeight > 0) {
      this.#rasterizeAlpha(character, data, { glyphHeight, glyphWidth, top, width });
      encodeSignedDistanceField({ data, width, height }, this.#options, this.#workspace);
    }

    return { advance: metrics.width, data, height, top, width };
  }

  #rasterizeAlpha(
    character: string,
    data: Uint8ClampedArray,
    metrics: { readonly glyphHeight: number; readonly glyphWidth: number; readonly top: number; readonly width: number }
  ): void {
    const { buffer } = this.#options;
    const { glyphHeight, glyphWidth, top, width } = metrics;
    this.#context.clearRect(0, 0, this.#size, this.#size);
    this.#context.fillText(character, buffer, buffer + top);
    const pixels = this.#context.getImageData(buffer, buffer, glyphWidth, glyphHeight).data;
    for (let y = 0; y < glyphHeight; y += 1) {
      for (let x = 0; x < glyphWidth; x += 1) {
        data[(y + buffer) * width + x + buffer] = Number(pixels[(y * glyphWidth + x) * 4 + 3]);
      }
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
  return context;
}

function createWorkspace(maximumFieldSize: number): SignedDistanceFieldWorkspace {
  const area = maximumFieldSize * maximumFieldSize;
  return {
    inner: new Float64Array(area),
    outer: new Float64Array(area),
    transform: createDistanceTransformWorkspace(maximumFieldSize)
  };
}

function encodeSignedDistanceField(
  { data: alpha, width, height }: Pick<RasterizedGlyphSDF, 'data' | 'width' | 'height'>,
  { cutoff, radius }: GlyphSDFRasterizerOptions,
  workspace: SignedDistanceFieldWorkspace
): void {
  const length = width * height;
  initializeDistanceGrids(alpha, length, workspace);
  for (const distances of [workspace.outer, workspace.inner]) {
    squaredEuclideanDistanceTransform({ distances, height, width, workspace: workspace.transform });
  }
  for (let index = 0; index < length; index += 1) {
    const signedDistance = Math.sqrt(Number(workspace.outer[index])) - Math.sqrt(Number(workspace.inner[index]));
    alpha[index] = Math.round(255 - 255 * (signedDistance / radius + cutoff));
  }
}

function initializeDistanceGrids(
  alpha: Uint8ClampedArray,
  length: number,
  workspace: SignedDistanceFieldWorkspace
): void {
  workspace.outer.fill(DISTANCE_INFINITY, 0, length);
  workspace.inner.fill(0, 0, length);
  for (let index = 0; index < length; index += 1) {
    const coverage = Number(alpha[index]) / 255;
    if (coverage === 0) continue;
    if (coverage === 1) {
      workspace.outer[index] = 0;
      workspace.inner[index] = DISTANCE_INFINITY;
      continue;
    }
    const edgeDistance = 0.5 - coverage;
    workspace.outer[index] = edgeDistance > 0 ? edgeDistance * edgeDistance : 0;
    workspace.inner[index] = edgeDistance < 0 ? edgeDistance * edgeDistance : 0;
  }
}
