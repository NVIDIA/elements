// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { takeSceneFeatureIdSnapshot, type SceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import type * as sources from '../../records/packed-record-source.js';
import {
  isExternalPackedRecordSource,
  getPackedRecordKind,
  isPackedRecordSource,
  isRecordCount
} from '../../records/packed-record-source.js';
import {
  EMPTY_PUBLICATION,
  type PackedPublicationState,
  packedLayers,
  publishPackedSourceGeneration
} from '../../records/packed-source-publication.js';
import type { RecordRenderData } from '../../records/storage.js';
import type { SceneShading } from '../../rendering/lighting.js';
import { notifyBodyPartsChanged } from '../body/part-notifications.js';
import { getSceneLayerKind, isSceneBodyPart, SCENE_SHAPE_TAG } from '../registry.js';
import { captureLayerSource, replacePreparedMarkerSource } from '../sources/prepared-record-source.js';
import { surfaceControls, type SurfaceState } from '../surface.js';
import type { MarkerBounds } from './bounds.js';
import { MarkerInstanceBuffer } from './instance-buffer.js';
import { semanticMarkerKinds, type SemanticMarkerKind } from './record-format.js';

interface MarkerLayerState extends PackedPublicationState, SurfaceState {
  readonly buffer: MarkerInstanceBuffer;
  childError: boolean;
  count: number | undefined;
  readonly kind: PrimitiveKind;
  source: sources.AnyPackedRecordSource<'marker'> | null;
  version: number;
}

export interface MarkerLayerRenderData extends RecordRenderData {
  readonly version: number;
  readonly bounds?: MarkerBounds | null;
  readonly kind: PrimitiveKind;
  readonly outlineOpaque: boolean;
  readonly outlineTransparent: boolean;
  readonly outlineVisible: boolean;
  readonly shading?: SceneShading;
}

const { states, changed, publish } = packedLayers<MarkerLayerState>({
  kind: 'marker',
  published: state => state.version++,
  strideError: 'Instance bytes must align to the marker stride.',
  valueError: 'Marker data must contain finite values and a nonzero quaternion.'
});

export const markerLayers = {
  ...states.readers(captureRenderData),
  publish,
  register(layer: HTMLElement, kind: PrimitiveKind, shading: SceneShading = 'lit'): void {
    states.set(layer, {
      ...EMPTY_PUBLICATION,
      buffer: new MarkerInstanceBuffer(kind),
      childError: false,
      count: undefined,
      kind,
      shading,
      version: 0
    });
  },

  ...surfaceControls(states, validateLayerChildren, notifyBodyPartsChanged),

  getAppearance: (layer: HTMLElement): Readonly<Pick<MarkerLayerState, 'source' | 'shading'>> => states.require(layer),

  setSource(layer: HTMLElement, value: MarkerLayerState['source'], kind?: SemanticMarkerKind): void {
    if (value !== null && !matchesMarkerSource(value, kind)) {
      throw new TypeError(
        'Layer source must be its matching record buffer, a compatible external marker source, or null.'
      );
    }
    const state = states.require(layer);
    const sourceCount = captureLayerSource(state, value, replacePreparedMarkerSource);
    state.sourceVersion = publishPackedSourceGeneration(value);
    state.sourceCount = sourceCount;
    if (state.count !== undefined && state.count > (value?.capacity ?? 0)) state.count = undefined;
    state.version += 1;
    changed(layer, state);
  },

  hasImplicitInstance(layer: HTMLElement): boolean {
    const { source, count } = states.require(layer);
    return source === null && count === undefined && layer.children.length === 0;
  },

  getCount: states.select('count'),

  setCount(layer: HTMLElement, value: number | undefined): void {
    const state = states.require(layer);
    const capacity = state.source?.capacity ?? 0;
    if (value !== undefined && !isRecordCount(value, capacity)) {
      throw new RangeError('Layer count must be a nonnegative integer within capacity.');
    }
    if (value === state.count) return;
    state.count = value;
    state.version += 1;
    notifyOwningScene(layer);
  },

  takeFeatureIds(layer: HTMLElement, targetCount: number): SceneFeatureIdSnapshot | undefined {
    const source = states.require(layer).source;
    return source === null ? undefined : takeSceneFeatureIdSnapshot(source, targetCount, layer);
  }
};

function matchesMarkerSource(value: unknown, kind?: SemanticMarkerKind): boolean {
  if (!isPackedRecordSource(value) || getPackedRecordKind(value) !== 'marker') return false;
  return kind === undefined || isExternalPackedRecordSource(value) || semanticMarkerKinds.get(value) === kind;
}

// eslint-disable-next-line complexity -- The snapshot keeps independent pass flags explicit.
function captureRenderData(layer: HTMLElement, mode: 'read' | 'take'): MarkerLayerRenderData {
  const state = states.require(layer);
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
    uploadRanges: ready && mode === 'take' ? state.buffer.takeUploadRanges() : [],
    version: state.version
  };
}

function validateLayerChildren(layer: HTMLElement, state: MarkerLayerState): void {
  const body = getSceneLayerKind(layer.localName) === 'body';
  state.childError = [...layer.children].some(child => !body || !isBodyChild(child));
  reportError(
    layer,
    'layer-child',
    state.childError &&
      (body
        ? 'Scene bodies allow only direct scene shape and mesh children.'
        : 'Source-backed instance layers do not accept element children.')
  );
  state.version += 1;
  notifyOwningScene(layer);
}

function isBodyChild(child: Element): boolean {
  return child.localName === SCENE_SHAPE_TAG || isSceneBodyPart(child);
}
