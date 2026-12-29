// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { LAYER_CHILD, LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { takeSceneFeatureIdSnapshot, type SceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import type * as sources from '../../records/packed-record-source.js';
import { getPackedRecordKind, isPackedRecordSource } from '../../records/packed-record-source.js';
import {
  type PackedPublicationState,
  publishPackedRecords,
  publishPackedSourceGeneration,
  reportRecordIssues
} from '../../records/packed-source-publication.js';
import type { SceneShading } from '../../rendering/lighting.js';
import type { RangeInterval } from '../../structures/range-set.js';
import { Registration } from '../../structures/registration.js';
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
  source: sources.AnyPackedRecordSource<'marker'> | null;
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

const layerStates = new Registration<HTMLElement, MarkerLayerState>('Element is not a registered marker layer.');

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
  const state = layerStates.require(layer);
  const observer = new MutationObserver(() => validateLayerChildren(layer, state));
  state.mutationObserver = observer;
  observer.observe(layer, { childList: true });
  validateLayerChildren(layer, state);
}

export function disconnectMarkerLayer(layer: HTMLElement): void {
  const state = layerStates.require(layer);
  state.mutationObserver?.disconnect();
  state.mutationObserver = undefined;
}

export function getLayerShading(layer: HTMLElement): SceneShading {
  return layerStates.require(layer).shading;
}

export function setLayerShading(layer: HTMLElement, shading: SceneShading): void {
  const state = layerStates.require(layer);
  if (state.shading === shading) return;
  state.shading = shading;
  notifyOwningScene(layer);
}

export function getLayerInstances(layer: HTMLElement): sources.AnyPackedRecordSource<'marker'> | null {
  return layerStates.require(layer).source;
}

export function setLayerInstances(layer: HTMLElement, value: sources.AnyPackedRecordSource<'marker'> | null): void {
  if (value !== null && !isMarkerSource(value)) {
    throw new TypeError('Layer instances must be a marker buffer, external marker source, or null.');
  }
  const state = layerStates.require(layer);
  state.source = value;
  state.publicationError = false;
  replacePreparedMarkerSource(state.buffer, value);
  state.sourceVersion = publishPackedSourceGeneration(value);
  state.sourceCount = value?.count ?? 0;
  if (state.count !== undefined && state.count > (value?.capacity ?? 0)) state.count = undefined;
  state.version += 1;
  updateBufferIssues(layer, state);
  notifyOwningScene(layer);
}

export function getLayerCount(layer: HTMLElement): number | undefined {
  return layerStates.require(layer).count;
}

export function setLayerCount(layer: HTMLElement, value: number | undefined): void {
  const state = layerStates.require(layer);
  const capacity = state.source?.capacity ?? 0;
  if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > capacity)) {
    throw new RangeError('Layer count must be a nonnegative integer within capacity.');
  }
  if (value === state.count) return;
  state.count = value;
  state.version += 1;
  notifyOwningScene(layer);
}

export function publishLayerInstances(layer: HTMLElement, options?: sources.SceneMarkerPublishOptions): void {
  const state = layerStates.require(layer);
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
  const state = layerStates.require(layer);
  const bytes = state.buffer.getUploadBytes();
  const ready = !state.childError && !state.publicationError && state.source !== null && state.buffer.ready;
  const count = ready ? Math.min(state.count ?? state.sourceCount, state.sourceCount) : 0;
  const outlinesActive = ready && state.kind === 'cube';
  const alpha = state.buffer.getAlphaStatus(count);
  return {
    bounds: ready ? state.buffer.getBounds(count) : null,
    bytes,
    count,
    kind: state.kind,
    opaque: alpha.opaqueFace,
    outlineOpaque: outlinesActive && alpha.opaqueOutline,
    outlineTransparent: outlinesActive && alpha.partialOutline,
    outlineVisible: outlinesActive && alpha.visibleOutline,
    ready,
    shading: state.shading,
    transparent: alpha.partialFace,
    uploadRanges: ready && options.consumeUploadRanges ? state.buffer.takeUploadRanges() : [],
    version: state.version
  };
}

export function takeMarkerLayerFeatureIdSnapshot(
  layer: HTMLElement,
  targetCount: number
): SceneFeatureIdSnapshot | undefined {
  const source = layerStates.require(layer).source;
  return source === null ? undefined : takeSceneFeatureIdSnapshot(source, targetCount, layer);
}

function validateLayerChildren(layer: HTMLElement, state: MarkerLayerState): void {
  const body = getSceneLayerSpec(layer.localName)?.kind === 'body';
  state.childError = [...layer.children].some(child => !body || !isBodyChild(child));
  diagnosticReporterService.update(layer, LAYER_CHILD, {
    active: state.childError,
    message: body
      ? 'Scene bodies allow only direct scene shape and mesh children.'
      : 'Source-backed instance layers do not accept element children.'
  });
  state.version += 1;
  notifyOwningScene(layer);
}

function updateBufferIssues(layer: HTMLElement, state: MarkerLayerState): void {
  reportRecordIssues(layer, state, {
    [LAYOUT_STRIDE_MISMATCH]: 'Instance bytes must align to the marker stride.',
    [LAYOUT_VALUE_INVALID]: 'Marker data must contain finite values and a nonzero quaternion.'
  });
}

function isMarkerSource(value: unknown): value is sources.AnyPackedRecordSource<'marker'> {
  return isPackedRecordSource(value) && getPackedRecordKind(value) === 'marker';
}

function isBodyChild(child: Element): boolean {
  return child.localName === SCENE_SHAPE_TAG || isSceneBodyPart(child);
}
