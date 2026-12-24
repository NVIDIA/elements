// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../../composition/scene/notifications.js';
import {
  LAYER_CHILD,
  LAYOUT_STRIDE_MISMATCH,
  LAYOUT_VALUE_INVALID,
  type SceneErrorCode
} from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { takeSceneFeatureIdSnapshot, type SceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import {
  getPackedRecordKind,
  isPackedRecordSource,
  type AnyPackedRecordSource,
  type SceneMarkerPublishOptions
} from '../../records/packed-record-source.js';
import {
  publishPackedRecords,
  publishPackedSourceGeneration,
  type PackedPublicationState
} from '../../records/packed-source-publication.js';
import type { SceneShading } from '../../rendering/lighting.js';
import type { RangeInterval } from '../../structures/range-set.js';
import { getSceneLayerSpec, isSceneBodyPart, SCENE_SHAPE_TAG } from '../registry.js';
import { replacePreparedMarkerSource } from '../sources/prepared-record-source.js';
import type { MarkerBounds } from './bounds.js';
import { MarkerInstanceBuffer } from './instance-buffer.js';

interface MarkerLayerState extends PackedPublicationState {
  readonly buffer: MarkerInstanceBuffer;
  childError: boolean;
  count: number | undefined;
  readonly kind: PrimitiveKind;
  mutationObserver?: MutationObserver;
  shading: SceneShading;
  source: AnyPackedRecordSource<'marker'> | null;
  version: number;
}

export interface MarkerLayerRenderData {
  readonly bounds?: MarkerBounds | null;
  readonly bytes: Uint8Array | null;
  readonly count: number;
  readonly kind: PrimitiveKind;
  readonly opaque: boolean;
  readonly outlineOpaque: boolean;
  readonly outlineTransparent: boolean;
  readonly outlineVisible: boolean;
  readonly ready: boolean;
  readonly shading?: SceneShading;
  readonly transparent: boolean;
  readonly uploadRanges: readonly RangeInterval[];
  readonly version: number;
}

const layerStates = new WeakMap<HTMLElement, MarkerLayerState>();

export function registerMarkerLayer(layer: HTMLElement, kind: PrimitiveKind, shading: SceneShading = 'lit'): void {
  layerStates.set(layer, {
    buffer: new MarkerInstanceBuffer(kind),
    childError: false,
    count: undefined,
    kind,
    publicationError: false,
    shading,
    source: null,
    sourceCount: 0,
    sourceVersion: -1,
    version: 0
  });
}

export function connectMarkerLayer(layer: HTMLElement): void {
  const state = getLayerState(layer);
  const observer = new MutationObserver(() => validateLayerChildren(layer, state));
  state.mutationObserver = observer;
  observer.observe(layer, { childList: true });
  validateLayerChildren(layer, state);
}

export function disconnectMarkerLayer(layer: HTMLElement): void {
  const state = getLayerState(layer);
  state.mutationObserver?.disconnect();
  state.mutationObserver = undefined;
}

export function getLayerShading(layer: HTMLElement): SceneShading {
  return getLayerState(layer).shading;
}

export function setLayerShading(layer: HTMLElement, shading: SceneShading): void {
  const state = getLayerState(layer);
  if (state.shading === shading) return;
  state.shading = shading;
  notifyOwningScene(layer);
}

export function getLayerInstances(layer: HTMLElement): AnyPackedRecordSource<'marker'> | null {
  return getLayerState(layer).source;
}

export function setLayerInstances(layer: HTMLElement, value: AnyPackedRecordSource<'marker'> | null): void {
  if (value !== null && !isMarkerSource(value)) {
    throw new TypeError('Layer instances must be a marker buffer, external marker source, or null.');
  }
  const state = getLayerState(layer);
  state.source = value;
  state.publicationError = false;
  replaceStreamedBuffer(state, value);
  state.sourceVersion = publishPackedSourceGeneration(value);
  state.sourceCount = value?.count ?? 0;
  if (state.count !== undefined && state.count > (value?.capacity ?? 0)) state.count = undefined;
  state.version += 1;
  updateBufferIssues(layer, state);
  notifyOwningScene(layer);
}

export function getLayerCount(layer: HTMLElement): number | undefined {
  return getLayerState(layer).count;
}

export function setLayerCount(layer: HTMLElement, value: number | undefined): void {
  const state = getLayerState(layer);
  const capacity = state.source?.capacity ?? 0;
  if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > capacity)) {
    throw new RangeError('Layer count must be a nonnegative integer within capacity.');
  }
  if (value === state.count) return;
  state.count = value;
  state.version += 1;
  notifyOwningScene(layer);
}

export function publishLayerInstances(layer: HTMLElement, options?: SceneMarkerPublishOptions): void {
  const state = getLayerState(layer);
  const source = state.source;
  if (source === null) return;
  const visualChanged = publishPackedRecords(state, source, {
    requested: options,
    unavailableStateMessage: 'Packed marker source state is unavailable.'
  });
  updateBufferIssues(layer, state);
  state.version += 1;
  notifyOwningScene(layer, visualChanged ? 'render' : 'identity');
}

export function isMarkerLayerRegistered(layer: HTMLElement): boolean {
  return layerStates.has(layer);
}

export function takeMarkerLayerRenderData(layer: HTMLElement): MarkerLayerRenderData {
  return createMarkerLayerRenderData(layer, { consumeUploadRanges: true });
}

/** Reads the published capture without consuming pending GPU uploads. */
export function getMarkerLayerRenderData(layer: HTMLElement): MarkerLayerRenderData {
  return createMarkerLayerRenderData(layer, { consumeUploadRanges: false });
}

// eslint-disable-next-line complexity -- The snapshot keeps independent pass flags explicit.
function createMarkerLayerRenderData(
  layer: HTMLElement,
  options: { readonly consumeUploadRanges: boolean }
): MarkerLayerRenderData {
  const state = getLayerState(layer);
  const bytes = state.buffer.getUploadBytes();
  const ready = !state.childError && !state.publicationError && state.source !== null && state.buffer.ready;
  const count = ready ? Math.min(state.count ?? state.sourceCount, state.sourceCount) : 0;
  const outlinesActive = ready && state.kind === 'cube';
  const faces = getFacePasses(state.buffer, count, ready);
  const outlines = getOutlinePasses(state.buffer, count, outlinesActive);
  return {
    bounds: ready ? state.buffer.getBounds(count) : null,
    bytes,
    count,
    kind: state.kind,
    opaque: faces.opaque,
    outlineOpaque: outlines.opaque,
    outlineTransparent: outlines.transparent,
    outlineVisible: outlinesActive && state.buffer.hasVisibleOutlineAlpha(count),
    ready,
    shading: state.shading,
    transparent: faces.transparent,
    uploadRanges: ready && options.consumeUploadRanges ? state.buffer.takeUploadRanges() : [],
    version: state.version
  };
}

export function takeMarkerLayerFeatureIdSnapshot(
  layer: HTMLElement,
  targetCount: number
): SceneFeatureIdSnapshot | undefined {
  const source = getLayerState(layer).source;
  return source === null ? undefined : takeSceneFeatureIdSnapshot(source, targetCount, layer);
}

function validateLayerChildren(layer: HTMLElement, state: MarkerLayerState): void {
  const body = getSceneLayerSpec(layer.localName)?.kind === 'body';
  state.childError = [...layer.children].some(child => !body || !isBodyChild(child));
  diagnosticReporterService.update({
    active: state.childError,
    code: LAYER_CHILD,
    element: layer,
    message: body
      ? 'Scene bodies allow only direct scene shape and mesh children.'
      : 'Source-backed instance layers do not accept element children.',
    severity: 'error'
  });
  state.version += 1;
  notifyOwningScene(layer);
}

function updateBufferIssues(layer: HTMLElement, state: MarkerLayerState): void {
  const issues = state.buffer.getIssues();
  updateIssue({
    active: issues.has(LAYOUT_STRIDE_MISMATCH),
    code: LAYOUT_STRIDE_MISMATCH,
    layer,
    message: 'Instance bytes must align to the marker stride.'
  });
  updateIssue({
    active: issues.has(LAYOUT_VALUE_INVALID) || state.publicationError,
    code: LAYOUT_VALUE_INVALID,
    layer,
    message: 'Marker data must contain finite values and a nonzero quaternion.'
  });
}

function updateIssue(options: { active: boolean; code: SceneErrorCode; layer: HTMLElement; message: string }): void {
  diagnosticReporterService.update({
    active: options.active,
    code: options.code,
    element: options.layer,
    message: options.message,
    severity: 'error'
  });
}

interface RenderPasses {
  readonly opaque: boolean;
  readonly transparent: boolean;
}

function getFacePasses(buffer: MarkerInstanceBuffer, count: number, active: boolean): RenderPasses {
  return active
    ? { opaque: buffer.hasOpaqueFaceAlpha(count), transparent: buffer.hasPartialFaceAlpha(count) }
    : { opaque: false, transparent: false };
}

function getOutlinePasses(buffer: MarkerInstanceBuffer, count: number, active: boolean): RenderPasses {
  return active
    ? { opaque: buffer.hasOpaqueOutlineAlpha(count), transparent: buffer.hasPartialOutlineAlpha(count) }
    : { opaque: false, transparent: false };
}

function replaceStreamedBuffer(state: MarkerLayerState, source: AnyPackedRecordSource<'marker'> | null): void {
  if (source === null) state.buffer.replace(null);
  else replacePreparedMarkerSource(state.buffer, source);
}

function isMarkerSource(value: unknown): value is AnyPackedRecordSource<'marker'> {
  return isPackedRecordSource(value) && getPackedRecordKind(value) === 'marker';
}

function getLayerState(layer: HTMLElement): MarkerLayerState {
  const state = layerStates.get(layer);
  if (!state) throw new TypeError('Element is not a registered marker layer.');
  return state;
}

function isBodyChild(child: Element): boolean {
  return child.localName === SCENE_SHAPE_TAG || isSceneBodyPart(child);
}
