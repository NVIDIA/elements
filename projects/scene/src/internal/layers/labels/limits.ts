// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { packed } from '../../records/layouts/define-layout.js';
import { isRecordCount } from '../../records/packed-record-source.js';

export const { layout: LABEL_GLYPH_LAYOUT, offsets: glyphOffset } = packed('nve.label-glyph', {
  'label-index': 'u32',
  xy: 'f32x2',
  size: 'f32x2',
  uv1: 'f32x2',
  uv2: 'f32x2'
});

/** Byte budget for one prepared label glyph run. */
export const MAX_LABEL_GLYPH_BYTES = 16 * 1024 * 1024;
export const LABEL_GLYPH_STRIDE = LABEL_GLYPH_LAYOUT.stride;
export const MAX_LABEL_COUNT = 65_536;
export const MAX_LABEL_TEXT_UNITS = Math.floor(MAX_LABEL_GLYPH_BYTES / LABEL_GLYPH_STRIDE);

export class LabelBudgetError extends RangeError {}

/** Budgets UTF-16 units as potential glyphs, including whitespace and surrogate pairs. */
export function validateLabelTextBudget(
  { texts, count }: { readonly texts: readonly string[]; readonly count: number },
  maxGlyphBytes = MAX_LABEL_GLYPH_BYTES,
  // Only extend a cached prefix while the text generation remains unchanged.
  prefix?: number[]
): void {
  if (!isRecordCount(count, MAX_LABEL_COUNT)) throw new LabelBudgetError('Label count exceeds the preparation limit.');
  const limit = Math.floor(Math.min(maxGlyphBytes, MAX_LABEL_GLYPH_BYTES) / LABEL_GLYPH_STRIDE);
  // Keep the common single-use scan independent of prefix storage.
  if (!prefix) return validateTextLengths(texts, count, limit);
  let units = prefix[Math.min(count, prefix.length - 1)] ?? 0;
  if (units > limit) throw new LabelBudgetError('Label text exceeds the glyph byte limit.');
  for (let index = prefix.length - 1; index < count; index++) {
    units += texts[index]?.length ?? 0;
    if (units > limit) throw new LabelBudgetError('Label text exceeds the glyph byte limit.');
    prefix.push(units);
  }
}

function validateTextLengths(texts: readonly string[], count: number, limit: number): void {
  let units = 0;
  for (let index = 0; index < count; index++) {
    units += texts[index]?.length ?? 0;
    if (units > limit) throw new LabelBudgetError('Label text exceeds the glyph byte limit.');
  }
}
