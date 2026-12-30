// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  yieldPreparation,
  resumePreparation,
  runPreparationSync,
  PREPARATION_CHUNK_SIZE,
  type PreparationContext
} from '../../rendering/preparation.js';
import type { RangeInterval } from '../../structures/range-set.js';
import type { LabelFontAtlas, LabelGlyphMetric } from './font/atlas.js';
import { glyphOffset, LABEL_GLYPH_STRIDE, validateLabelTextBudget } from './limits.js';
export { LABEL_GLYPH_STRIDE } from './limits.js';

export type LabelWidthPrecision = 'number' | 'float32';

export interface LabelGlyphRun {
  readonly bytes: Uint8Array;
  /** Prefix sums delimit each label's glyph range; the final entry holds the total. */
  readonly offsets: Uint32Array;
}

export interface LabelGlyphLayout {
  readonly offsets: Uint32Array;
  readonly texts: string[];
  readonly widthPrecision: LabelWidthPrecision;
}

export interface LabelGlyphUpdate {
  readonly start: number;
  readonly texts: readonly string[];
  readonly offset: number;
  readonly bytes: Uint8Array;
}

interface LabelGlyphInput {
  readonly atlas: LabelFontAtlas;
  readonly count: number;
  readonly texts: readonly string[];
}

interface LabelGlyphPreparationOptions extends LabelGlyphInput {
  readonly maxGlyphBytes?: number;
  readonly context: PreparationContext;
}

interface LabelMetrics {
  readonly offsets: Uint32Array;
  readonly widths: number[] | Float32Array;
}

type LabelChunk = (index: number, characters: string, finished: boolean) => void;

export function createLabelGlyphRun(texts: readonly string[], count: number, atlas: LabelFontAtlas): LabelGlyphRun {
  validateLabelTextBudget(texts, count);
  const options = { atlas, count, texts };
  const metrics = runPreparationSync(buildLabelMetrics(options, 'number', Number.MAX_SAFE_INTEGER));
  const bytes = runPreparationSync(buildGlyphBytes(options, metrics, { chunkSize: Number.MAX_SAFE_INTEGER }));
  return { bytes, offsets: metrics.offsets };
}

/** Packs bounded edits that preserve the glyph range of each label in the installed layout. */
export function createLabelGlyphUpdates(
  options: LabelGlyphInput & { readonly layout: LabelGlyphLayout }
): LabelGlyphUpdate[] | undefined {
  const { atlas, count, layout, texts } = options;
  const ranges = findChangedLabels(texts, layout.texts, count);
  if (!ranges) return undefined;
  const updates: LabelGlyphUpdate[] = [];
  for (const { offset: start, size } of ranges) {
    const range = { atlas, count: size, texts: texts.slice(start, start + size) };
    const metrics = runPreparationSync(buildLabelMetrics(range, layout.widthPrecision, Number.MAX_SAFE_INTEGER));
    const firstGlyph = layout.offsets[start];
    if (firstGlyph === undefined) return undefined;
    if (metrics.offsets.some((offset, index) => firstGlyph + offset !== layout.offsets[start + index])) {
      return undefined;
    }
    const bytes = runPreparationSync(
      buildGlyphBytes(range, metrics, { chunkSize: Number.MAX_SAFE_INTEGER, firstLabel: start })
    );
    updates.push({ start, texts: range.texts, offset: firstGlyph * LABEL_GLYPH_STRIDE, bytes });
  }
  return updates;
}

function findChangedLabels(
  texts: readonly string[],
  installed: readonly string[],
  count: number
): RangeInterval[] | undefined {
  const ranges: RangeInterval[] = [];
  let work = 0;
  for (let index = 0; index < count; index += 1) {
    const text = texts[index] ?? '';
    if (text === (installed[index] ?? '')) continue;
    work += 1 + text.length * 2;
    if (work > PREPARATION_CHUNK_SIZE) return undefined;
    const previous = ranges.at(-1);
    if (previous && previous.offset + previous.size === index) previous.size += 1;
    else ranges.push({ offset: index, size: 1 });
  }
  return ranges;
}

/** Builds a glyph run in bounded tasks and returns undefined when its generation is obsolete. */
export async function prepareLabelGlyphRun(options: LabelGlyphPreparationOptions): Promise<LabelGlyphRun | undefined> {
  const { context } = options;
  validateLabelTextBudget(options.texts, options.count, options.maxGlyphBytes);
  if (!(await yieldPreparation(context))) return undefined;
  const metrics = await resumePreparation(buildLabelMetrics(options, 'float32'), context);
  if (!metrics) return undefined;
  const bytes = await resumePreparation(buildGlyphBytes(options, metrics), context);
  return bytes && context.isCurrent() ? { bytes, offsets: metrics.offsets } : undefined;
}

function* buildLabelMetrics(
  options: LabelGlyphInput,
  widthPrecision: LabelWidthPrecision,
  chunkSize = PREPARATION_CHUNK_SIZE
): Generator<void, LabelMetrics, void> {
  const { count, atlas } = options;
  const offsets = new Uint32Array(count + 1);
  // Preserve the existing width rounding of each caller before packing glyph coordinates.
  const widths = widthPrecision === 'float32' ? new Float32Array(count) : new Array<number>(count);
  let advance = 0;
  let glyphCount = 0;
  yield* visitLabelChunks(options, chunkSize, (index, characters, finished) => {
    let width = advance;
    for (const sourceCharacter of characters) {
      const { glyph, drawable } = resolveGlyph(sourceCharacter, atlas);
      if (drawable) glyphCount += 1;
      width += glyph.xAdvance;
    }
    advance = finished ? 0 : width;
    if (finished) {
      offsets[index + 1] = glyphCount;
      widths[index] = width;
    }
  });
  return { offsets, widths };
}

function* buildGlyphBytes(
  options: LabelGlyphInput,
  { offsets, widths }: LabelMetrics,
  { chunkSize = PREPARATION_CHUNK_SIZE, firstLabel = 0 }: { chunkSize?: number; firstLabel?: number } = {}
): Generator<void, Uint8Array, void> {
  const { atlas, count } = options;
  const bytes = new Uint8Array((offsets[count] ?? 0) * LABEL_GLYPH_STRIDE);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let byteOffset = 0;
  let advance = 0;
  yield* visitLabelChunks(options, chunkSize, (index, characters, finished) => {
    const halfWidth = (widths[index] ?? 0) * 0.5;
    let offset = byteOffset;
    let cursor = advance;
    for (const sourceCharacter of characters) {
      const { glyph, drawable } = resolveGlyph(sourceCharacter, atlas);
      if (drawable) {
        view.setUint32(offset + glyphOffset['label-index'], firstLabel + index, true);
        view.setFloat32(offset + glyphOffset.xy, cursor - halfWidth, true);
        view.setFloat32(offset + glyphOffset.xy + 4, glyph.yOffset - atlas.lineHeight * 0.5, true);
        writeGlyphMetrics(view, offset, glyph);
        offset += LABEL_GLYPH_STRIDE;
      }
      cursor += glyph.xAdvance;
    }
    byteOffset = offset;
    advance = finished ? 0 : cursor;
  });
  return bytes;
}

function writeGlyphMetrics(view: DataView, offset: number, glyph: LabelGlyphMetric): void {
  view.setFloat32(offset + glyphOffset.size, glyph.width, true);
  view.setFloat32(offset + glyphOffset.size + 4, glyph.height, true);
  view.setFloat32(offset + glyphOffset.uv1, glyph.u1, true);
  view.setFloat32(offset + glyphOffset.uv1 + 4, glyph.v1, true);
  view.setFloat32(offset + glyphOffset.uv2, glyph.u2, true);
  view.setFloat32(offset + glyphOffset.uv2 + 4, glyph.v2, true);
}

function* visitLabelChunks(
  { count, texts }: Pick<LabelGlyphInput, 'count' | 'texts'>,
  chunkSize: number,
  visit: LabelChunk
): Generator<void> {
  let characterOffset = 0;
  let work = 0;
  for (let labelIndex = 0; labelIndex < count;) {
    const text = texts[labelIndex] ?? '';
    const characters = labelTextSpan(text, characterOffset, chunkSize - work);
    characterOffset += characters.length;
    const finished = characterOffset === text.length;
    visit(labelIndex, characters, finished);
    if (finished) {
      labelIndex += 1;
      characterOffset = 0;
    }
    work += Math.max(1, characters.length);
    if (work >= chunkSize) {
      work = 0;
      yield;
    }
  }
}

/** Bounds UTF-16 spans while keeping surrogate pairs together. */
function labelTextSpan(text: string, start: number, budget: number): string {
  if (start === 0 && text.length <= budget) return text;
  let end = Math.min(text.length, start + budget);
  const before = text.charCodeAt(end - 1);
  const after = text.charCodeAt(end);
  if (before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff) end += 1;
  return text.slice(start, end);
}

function resolveGlyph(character: string, atlas: LabelFontAtlas) {
  const code = character.charCodeAt(0);
  const ascii = atlas.ascii?.[code];
  if (ascii) return { glyph: ascii, drawable: code !== 32 };
  const space = character === '\t' || character === '\r' || character === '\n';
  const key = space ? ' ' : character;
  const glyph = atlas.glyphs.get(key);
  if (glyph) return { glyph, drawable: key !== ' ' };
  const replacement = atlas.glyphs.get(atlas.replacement);
  if (!replacement) throw new TypeError('The SDF label atlas has no replacement glyph.');
  return { glyph: replacement, drawable: !space && atlas.replacement !== ' ' };
}
