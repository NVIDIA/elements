// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LABEL } from '../../records/layouts/built-ins.js';
import { getPackedRecordKind, isPackedRecordSource } from '../../records/packed-record-source.js';
import type { RecordPublicationRange, ScenePublishOptions } from '../../records/packed-record-source.js';
import {
  EMPTY_PUBLICATION,
  type PackedPublicationState,
  packedLayers
} from '../../records/packed-source-publication.js';
import type { RecordRenderData } from '../../records/storage.js';
import { vertexLayerControls } from '../sources/prepared-record-source.js';
import { VertexStreamBuffer } from '../streaming/vertex-stream.js';
import type { LabelSource } from './buffer.js';
import { labelSourceTexts, hasVisibleLabelText, labelRecordIsValid } from './data.js';
import { MAX_LABEL_COUNT, MAX_LABEL_TEXT_UNITS } from './limits.js';

export interface LabelLayerRenderData extends RecordRenderData {
  readonly hasVisibleText: boolean;
  /** Check for superseding publications between asynchronous preparation chunks. */
  readonly isCurrentText: (capture: Pick<LabelLayerRenderData, 'count' | 'sourceCount' | 'textVersion'>) => boolean;
  readonly opaque: false;
  readonly pickable: boolean;
  readonly sourceCount: number;
  readonly texts: readonly string[];
  readonly textVersion: number;
}

interface LabelLayerState extends PackedPublicationState {
  readonly buffer: VertexStreamBuffer;
  readonly isCurrentText: LabelLayerRenderData['isCurrentText'];
  source: LabelSource | null;
  texts: string[];
  textVersion: number;
}

const layers = packedLayers<LabelLayerState>({
  kind: 'label',
  strideError: 'Streamed label bytes must align to the canonical record stride.',
  valueError: 'Streamed label fields contain invalid values.',
  commitRanges: commitPublishedTexts
});

const { states } = layers;

export function registerLabelLayer(layer: HTMLElement): void {
  const state: LabelLayerState = {
    ...EMPTY_PUBLICATION,
    buffer: new VertexStreamBuffer(LABEL, { validateRecord: labelRecordIsValid }),
    isCurrentText: capture =>
      !state.publicationError &&
      state.textVersion === capture.textVersion &&
      state.sourceCount === capture.sourceCount &&
      state.buffer.effectiveCount === capture.count,
    texts: [],
    textVersion: 0
  };
  states.set(layer, state);
}

export const labelLayers = vertexLayerControls(captureRenderData, layers, {
  check(_, source) {
    if (
      source !== null &&
      (!isPackedRecordSource(source) || getPackedRecordKind(source) !== 'label' || !labelSourceTexts.get(source))
    ) {
      throw new TypeError('Label layers require a label record source.');
    }
  },
  replaced: state => {
    state.texts = state.source ? copySourceTexts(state.source) : [];
    state.textVersion++;
  }
});

export const publishLabelLayer: (layer: HTMLElement, options?: ScenePublishOptions) => void = layers.publish;

function captureRenderData(layer: HTMLElement, mode: 'read' | 'take'): LabelLayerRenderData {
  const state = states.require(layer);
  const data = state.buffer.toRenderData({
    consumeUploadRanges: mode === 'take' && !state.publicationError
  });
  const ready = !state.publicationError && data.ready;
  const count = ready ? data.count : 0;
  const hasVisibleText = activeTextsHaveVisibleContent(state.texts, count);
  return {
    bytes: ready ? data.bytes : null,
    count,
    hasVisibleText,
    isCurrentText: state.isCurrentText,
    opaque: false,
    pickable: hasVisibleText,
    ready,
    sourceCount: state.sourceCount,
    texts: state.texts,
    textVersion: state.textVersion,
    transparent: hasVisibleText,
    uploadRanges: ready ? data.uploadRanges : []
  };
}

function activeTextsHaveVisibleContent(texts: readonly string[], count: number): boolean {
  if (count > MAX_LABEL_COUNT) return true;
  let remaining = MAX_LABEL_TEXT_UNITS;
  for (let index = 0; index < count; index += 1) {
    const text = texts[index] ?? '';
    remaining -= text.length;
    if (remaining < 0 || hasVisibleLabelText(text)) return true;
  }
  return false;
}

function commitPublishedTexts(
  state: LabelLayerState,
  source: LabelSource,
  ranges: readonly RecordPublicationRange[]
): void {
  if (ranges.length === 0) return;
  const sourceTexts = labelSourceTexts.get(source);
  if (!sourceTexts) throw new TypeError('Label source text is unavailable.');
  let changed = state.texts.length !== source.capacity;
  if (changed) state.texts = Array.from<string>({ length: source.capacity }).fill('');
  for (const { start, count } of ranges) {
    const end = start + count;
    for (let index = start; index < end; index += 1) {
      const text = sourceTexts[index] ?? '';
      if (state.texts[index] !== text) {
        state.texts[index] = text;
        changed = true;
      }
    }
  }
  if (changed) state.textVersion += 1;
}

function copySourceTexts(source: LabelSource): string[] {
  const texts = labelSourceTexts.get(source);
  if (!texts || texts.length !== source.capacity) throw new TypeError('Label source text is unavailable.');
  return [...texts];
}
