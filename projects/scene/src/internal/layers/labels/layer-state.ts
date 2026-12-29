// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID } from '../../diagnostics/errors.js';
import { LABEL } from '../../records/layouts/built-ins.js';
import { getPackedRecordKind, isPackedRecordSource } from '../../records/packed-record-source.js';
import type { ScenePublishOptions } from '../../records/packed-record-source.js';
import {
  type PackedPublicationState,
  publishPackedRecords,
  publishPackedSourceGeneration,
  reportRecordIssues
} from '../../records/packed-source-publication.js';
import type { RangeInterval } from '../../structures/range-set.js';
import { Registration } from '../../structures/registration.js';
import { replacePreparedVertexSource } from '../sources/prepared-record-source.js';
import { VertexStreamBuffer } from '../streaming/vertex-stream.js';
import type { LabelSource } from './buffer.js';
import { hasVisibleLabelText, labelRecordIsValid } from './data.js';
import { MAX_LABEL_COUNT, MAX_LABEL_TEXT_UNITS } from './limits.js';
import { getLabelSourceTexts } from './source.js';

export interface LabelLayerRenderData {
  readonly bytes: Uint8Array | null;
  readonly count: number;
  readonly hasVisibleText: boolean;
  /** Check for superseding publications between asynchronous preparation chunks. */
  readonly isCurrentText: (capture: Pick<LabelLayerRenderData, 'count' | 'sourceCount' | 'textVersion'>) => boolean;
  readonly opaque: false;
  readonly pickable: boolean;
  readonly ready: boolean;
  readonly sourceCount: number;
  readonly texts: readonly string[];
  readonly textVersion: number;
  readonly transparent: boolean;
  readonly uploadRanges: readonly RangeInterval[];
}

interface LabelLayerState extends PackedPublicationState {
  readonly buffer: VertexStreamBuffer;
  readonly isCurrentText: LabelLayerRenderData['isCurrentText'];
  source: LabelSource | null;
  texts: string[];
  textVersion: number;
}

const states = new Registration<HTMLElement, LabelLayerState>('Element is not a registered label layer.');

export function registerLabelLayer(layer: HTMLElement): void {
  const state: LabelLayerState = {
    buffer: new VertexStreamBuffer(LABEL, { validateRecord: labelRecordIsValid }),
    isCurrentText: capture =>
      !state.publicationError &&
      state.textVersion === capture.textVersion &&
      state.sourceCount === capture.sourceCount &&
      state.buffer.effectiveCount === capture.count,
    publicationError: false,
    source: null,
    sourceCount: 0,
    sourceVersion: -1,
    texts: [],
    textVersion: 0
  };
  states.set(layer, state);
}

export function getLabelLayerSource(layer: HTMLElement): LabelSource | null {
  return states.require(layer).source;
}

export function setLabelLayerSource(layer: HTMLElement, source: LabelSource | null): void {
  const state = states.require(layer);
  assertMatchingSource(source);
  state.source = source;
  state.publicationError = false;
  replaceLabelSource(state, source);
  state.textVersion += 1;
  updateDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function getLabelLayerCount(layer: HTMLElement): number | undefined {
  return states.require(layer).buffer.count;
}

export function setLabelLayerCount(layer: HTMLElement, count: number | undefined): void {
  const state = states.require(layer);
  state.buffer.setCount(count);
  updateDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function publishLabelLayer(layer: HTMLElement, options?: ScenePublishOptions): void {
  const state = states.require(layer);
  const source = state.source;
  if (source === null) return;
  const changes = { text: false };
  const visualChanged = publishPackedRecords(state, source, {
    requested: options,
    unavailableStateMessage: 'Packed label source state is unavailable.',
    commitRange: range => {
      changes.text = copyPublishedTexts({ ...range, source, state }) || changes.text;
    }
  });
  if (changes.text) state.textVersion += 1;
  updateDiagnostics(layer, state);
  notifyOwningScene(layer, visualChanged || changes.text ? 'render' : 'identity');
}

function replaceLabelSource(state: LabelLayerState, source: LabelSource | null): void {
  replacePreparedVertexSource(state.buffer, source);
  state.sourceCount = source?.count ?? 0;
  state.texts = source ? copySourceTexts(source) : [];
  state.sourceVersion = publishPackedSourceGeneration(source);
}

export function takeLabelLayerRenderData(layer: HTMLElement): LabelLayerRenderData {
  return createLabelLayerRenderData(layer, { consumeUploadRanges: true });
}

/** Reads the published capture without consuming pending GPU uploads. */
export function getLabelLayerRenderData(layer: HTMLElement): LabelLayerRenderData {
  return createLabelLayerRenderData(layer, { consumeUploadRanges: false });
}

function createLabelLayerRenderData(
  layer: HTMLElement,
  options: { readonly consumeUploadRanges: boolean }
): LabelLayerRenderData {
  const state = states.require(layer);
  const data = state.buffer.toRenderData({
    consumeUploadRanges: options.consumeUploadRanges && !state.publicationError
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

export function isLabelLayerRegistered(layer: HTMLElement): boolean {
  return states.has(layer);
}

function copyPublishedTexts(options: {
  readonly count: number;
  readonly source: LabelSource;
  readonly start: number;
  readonly state: LabelLayerState;
}): boolean {
  const { count, source, start, state } = options;
  const sourceTexts = getLabelSourceTexts(source);
  if (!sourceTexts) throw new TypeError('Label source text is unavailable.');
  let changed = false;
  const end = start + count;
  if (state.texts.length !== source.capacity) {
    state.texts = Array.from<string>({ length: source.capacity }).fill('');
    changed = true;
  }
  for (let index = start; index < end; index += 1) {
    const text = sourceTexts[index] ?? '';
    if (state.texts[index] !== text) {
      state.texts[index] = text;
      changed = true;
    }
  }
  return changed;
}

function copySourceTexts(source: LabelSource): string[] {
  const texts = getLabelSourceTexts(source);
  if (!texts || texts.length !== source.capacity) throw new TypeError('Label source text is unavailable.');
  return [...texts];
}

function updateDiagnostics(layer: HTMLElement, state: LabelLayerState): void {
  reportRecordIssues(layer, state, {
    [LAYOUT_STRIDE_MISMATCH]: 'Streamed label bytes must align to the canonical record stride.',
    [LAYOUT_VALUE_INVALID]: 'Streamed label fields contain invalid values.'
  });
}

function assertMatchingSource(source: LabelSource | null): void {
  if (source === null) return;
  if (!isPackedRecordSource(source) || getPackedRecordKind(source) !== 'label' || !getLabelSourceTexts(source)) {
    throw new TypeError('Label layers require a label record source.');
  }
}
