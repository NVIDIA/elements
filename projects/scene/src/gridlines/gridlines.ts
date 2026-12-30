// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { positiveFiniteOr } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { parseCSSColor } from '../internal/color/color.js';
import { sameRGBA } from '../internal/color/rgba.js';
import type { RGBA } from '../internal/color/types.js';
import { createPositiveFiniteNumberConverter } from '../internal/dom/attribute-converters.js';
import { scenePlatform } from '../internal/gpu/platform.js';
import { gridlineSamplers, setGridlinesCheckerboard } from '../internal/layers/gridlines.js';
import { FramedElement } from '../internal/layers/layer-element.js';
import { REFERENCE_LINES } from '../internal/layers/lines/data.js';
import { registerStreamingLayer, streamingLayers } from '../internal/layers/streaming/layer-state.js';
import { createCheckerboardVertices, createGridVertices, MAX_GRID_COUNT } from './utils.js';
import hostStyles from '../internal/dom/host.css?inline';
import styles from './gridlines.css?inline';

const DEFAULT_SPACING = 1;
const DEFAULT_COUNT = 10;
const DEFAULT_COLOR: RGBA = [162 / 255, 162 / 255, 162 / 255, 1];
const DEFAULT_WIDTH = 1;
const DEFAULT_ALTERNATE_COLOR: RGBA = [240 / 255, 240 / 255, 240 / 255, 1];

const patternConverter = { fromAttribute: normalizePattern };

const countConverter = {
  fromAttribute(value: string | null): number {
    return normalizeCount(value === null ? DEFAULT_COUNT : Number(value));
  }
};

/**
 * @element nve-scene-gridlines
 * @description Renders a finite grid or checkerboard on the local plane at Z = 0. Reference a named frame to place and orient the plane.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/gridlines
 * @cssprop --color - Sets the line or primary square color. Defaults to the theme's border color.
 * @cssprop --alternate-color - Sets the alternate square color. Defaults to the theme's canvas background.
 * @stable false
 */
export class SceneGridlines extends FramedElement {
  static styles = useStyles([hostStyles, styles]);

  static readonly metadata = {
    tag: 'nve-scene-gridlines',
    version: '0.0.0'
  };

  #rgba = DEFAULT_COLOR;
  #alternateRGBA = DEFAULT_ALTERNATE_COLOR;
  #colorSource?: string;
  #alternateColorSource?: string;

  /** Reference-grid pattern. Checkerboards contain filled squares without line borders. */
  @normalizeInput<'lines' | 'checkerboard'>(normalizePattern)
  @property({ converter: patternConverter })
  accessor pattern: 'lines' | 'checkerboard' = 'lines';

  /** World-unit distance between grid lines or side length of one checkerboard square. */
  @normalizeInput(normalizeSpacing)
  @property({ converter: createPositiveFiniteNumberConverter(DEFAULT_SPACING) })
  accessor spacing: number = DEFAULT_SPACING;

  /** Number of cells from the origin to each grid edge. */
  @normalizeInput(normalizeCount)
  @property({ converter: countConverter })
  accessor count: number = DEFAULT_COUNT;

  /** Screen-space line width in CSS pixels. Inactive for the checkerboard pattern. */
  @normalizeInput((value: number) => positiveFiniteOr(value, DEFAULT_WIDTH))
  @property({ converter: createPositiveFiniteNumberConverter(DEFAULT_WIDTH) })
  accessor width: number = DEFAULT_WIDTH;

  constructor() {
    super();
    registerStreamingLayer(this, { ...REFERENCE_LINES, depthBias: true });
    gridlineSamplers.set(this, this.#sampleColors);
    this.#replaceVertices();
  }

  protected override updated(): void {
    this.#sampleColors();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has('pattern') ||
      changed.has('spacing') ||
      changed.has('count') ||
      (this.pattern === 'lines' && changed.has('width'))
    ) {
      this.#replaceVertices();
    }
  }

  readonly #sampleColors = (): void => {
    if (!this.hasUpdated) return;
    const computed = scenePlatform.getComputedStyle(this);
    const color = resolveGridColor(computed, '--color');
    const alternateColor =
      this.pattern === 'checkerboard' ? resolveGridColor(computed, '--alternate-color') : this.#alternateColorSource;
    if (color === this.#colorSource && alternateColor === this.#alternateColorSource) return;
    this.#colorSource = color;
    this.#alternateColorSource = alternateColor;
    const rgba = parseCSSColor(color) ?? DEFAULT_COLOR;
    const alternateRGBA = resolveAlternateColor(alternateColor);
    if (sameRGBA(this.#rgba, rgba) && sameRGBA(this.#alternateRGBA, alternateRGBA)) return;
    this.#rgba = rgba;
    this.#alternateRGBA = alternateRGBA;
    this.#replaceVertices();
  };

  #replaceVertices(): void {
    const checkerboard = this.pattern === 'checkerboard';
    const options = {
      alternateColor: this.#alternateRGBA,
      color: this.#rgba,
      count: this.count,
      spacing: this.spacing,
      width: this.width
    };
    const source = checkerboard ? createCheckerboardVertices(options) : createGridVertices(options);
    setGridlinesCheckerboard(this, checkerboard ? options : undefined);
    streamingLayers.setSource(this, source);
  }
}

/** Normalizes writes before Lit compares the published grid settings. */
function normalizeInput<Value>(normalize: (value: Value) => Value) {
  return (_prototype: SceneGridlines, _name: string, descriptor: TypedPropertyDescriptor<Value>): void => {
    const { set } = descriptor;
    if (!set) throw new TypeError('A grid setting requires a writable accessor.');
    descriptor.set = function (this: SceneGridlines, value: Value) {
      set.call(this, normalize(value));
    };
  };
}

function normalizePattern(value: unknown): 'lines' | 'checkerboard' {
  return value === 'checkerboard' ? value : 'lines';
}

function normalizeSpacing(value: number): number {
  return Number.isFinite(value) && value > 0 && value <= Number.MAX_VALUE / MAX_GRID_COUNT ? value : DEFAULT_SPACING;
}

function normalizeCount(value: number): number {
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_GRID_COUNT ? value : DEFAULT_COUNT;
}

function resolveAlternateColor(source: string | undefined): RGBA {
  return source === undefined ? DEFAULT_ALTERNATE_COLOR : (parseCSSColor(source) ?? DEFAULT_ALTERNATE_COLOR);
}

function resolveGridColor(computed: CSSStyleDeclaration, name: '--color' | '--alternate-color'): string {
  const source = computed.getPropertyValue(name).trim();
  return source.toLowerCase() === 'currentcolor' ? computed.color : source;
}
