// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createGlyphRasterizer, FONT_BUFFER } from './glyph-sdf.js';

export interface LabelGlyphMetric {
  readonly height: number;
  readonly u1: number;
  readonly u2: number;
  readonly v1: number;
  readonly v2: number;
  readonly width: number;
  readonly xAdvance: number;
  readonly yOffset: number;
}

export interface LabelFontAtlas {
  readonly ascii?: readonly (LabelGlyphMetric | undefined)[];
  readonly data: Uint8Array;
  readonly glyphs: ReadonlyMap<string, LabelGlyphMetric>;
  readonly height: number;
  readonly lineHeight: number;
  readonly replacement: string;
  readonly width: number;
}

const REPLACEMENT_CHARACTER = '\uFFFD';
const ATLAS_SIZE = 1024;
export const LABEL_REFERENCE_LINE_HEIGHT = 72;

let cachedAtlas: LabelFontAtlas | undefined;

export function getLabelFontAtlas(): LabelFontAtlas {
  return (cachedAtlas ??= createAtlas());
}

function createAtlas(): LabelFontAtlas {
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE);
  const glyphs = populateAtlas(data);
  return {
    ascii: Array.from({ length: 127 }, (_, index) => glyphs.get(String.fromCharCode(index))),
    data,
    glyphs,
    height: ATLAS_SIZE,
    lineHeight: LABEL_REFERENCE_LINE_HEIGHT,
    replacement: REPLACEMENT_CHARACTER,
    width: ATLAS_SIZE
  };
}

function populateAtlas(data: Uint8Array) {
  const rasterize = createGlyphRasterizer();
  const glyphs = new Map<string, LabelGlyphMetric>();
  const cursor = { x: 0, y: 0, rowHeight: 0 };
  const characters = Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 32));
  const rasters = [REPLACEMENT_CHARACTER, ...characters].map(character => ({ character, ...rasterize(character) }));
  const lineHeight = Math.max(...rasters.map(sdf => sdf.height));
  const maxAscent = Math.max(...rasters.map(sdf => sdf.top));
  const scale = LABEL_REFERENCE_LINE_HEIGHT / lineHeight;
  for (const sdf of rasters) {
    const { x, y } = placeGlyph(cursor, data, sdf);
    glyphs.set(sdf.character, {
      height: sdf.height * scale,
      width: sdf.width * scale,
      u1: (x + 0.5) / ATLAS_SIZE,
      u2: (x + sdf.width - 0.5) / ATLAS_SIZE,
      v1: (y + sdf.height - 0.5) / ATLAS_SIZE,
      v2: (y + 0.5) / ATLAS_SIZE,
      xAdvance: Math.max(sdf.advance, sdf.width - FONT_BUFFER) * scale,
      yOffset: (lineHeight - (maxAscent - sdf.top) - sdf.height) * scale
    });
  }
  return glyphs;
}

function placeGlyph(
  cursor: { x: number; y: number; rowHeight: number },
  data: Uint8Array,
  sdf: ReturnType<ReturnType<typeof createGlyphRasterizer>>
) {
  if (cursor.x + sdf.width > ATLAS_SIZE) {
    cursor.x = 0;
    cursor.y += cursor.rowHeight;
    cursor.rowHeight = 0;
  }
  const { x, y } = cursor;
  if (y + sdf.height > ATLAS_SIZE) throw new RangeError('The SDF label atlas exceeded its fixed capacity.');
  for (let row = 0; row < sdf.height; row++) {
    const start = row * sdf.width;
    data.set(sdf.data.subarray(start, start + sdf.width), ATLAS_SIZE * (y + row) + x);
  }
  cursor.rowHeight = Math.max(cursor.rowHeight, sdf.height);
  cursor.x += sdf.width;
  return { x, y };
}
