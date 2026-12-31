// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getElementFeatureIdSnapshot, updateElementFeatureIdInactive } from '../../interaction/element-feature-id.js';
import { takeSceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import type { SceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import { isInteractiveLayer } from '../../interaction/target.js';
import { bodyLayers } from '../../layers/body/layer-state.js';
import { getGridlinesCheckerboard } from '../../layers/gridlines.js';
import { heightfieldLayers } from '../../layers/heightfield/layer-state.js';
import { labelLayers } from '../../layers/labels/layer-state.js';
import { markerLayers } from '../../layers/markers/layer-state.js';
import { meshLayers } from '../../layers/mesh/layer-state.js';
import { getPointSizes, normalizePointShape } from '../../layers/points/data.js';
import { polygonLayers } from '../../layers/polygon/layer-state.js';
import type * as registry from '../../layers/registry.js';
import { getSceneLayerKind, isSceneBodyPart, isStreamSceneLayerKind } from '../../layers/registry.js';
import { getStreamingLayerKind, streamingLayers } from '../../layers/streaming/layer-state.js';
import type { MeshRenderItem, RenderItemBase, SceneRenderItem } from '../../rendering/render-items.js';
import { getPickItemCount } from '../../rendering/render-items.js';
import { getFrameWorldMatrixPrecise } from '../frame/state.js';

interface LayerRecord<Kind extends registry.SceneLayerKind> {
  readonly kind: Kind;
  readonly layer: HTMLElement;
  readonly status: 'pending' | 'registered';
}

export type SceneLayerRecord = { [Kind in registry.SceneLayerKind]: LayerRecord<Kind> }[registry.SceneLayerKind];

type MeshLayerKind = registry.MeshSceneLayerKind | 'heightfield';

const layers = {
  body: bodyLayers,
  heightfield: heightfieldLayers,
  label: labelLayers,
  line: streamingLayers,
  marker: markerLayers,
  mesh: meshLayers,
  point: streamingLayers,
  polygon: polygonLayers,
  triangle: streamingLayers
};

/** Query published geometry without taking the renderer's pending uploads. */
export function readMeshLayerData(layer: HTMLElement, kind: MeshLayerKind): MeshRenderItem['data'] {
  return layers[kind].read(layer);
}

/** Resolves one supported layer to a closed pending or registered record. */
export function resolveSceneLayer(layer: HTMLElement): SceneLayerRecord | undefined {
  const kind = getSceneLayerKind(layer.localName);
  if (!kind || isSceneBodyPart(layer)) return undefined;
  if (!layers[kind].registered(layer)) return { kind, layer, status: 'pending' };
  return { kind: isStreamSceneLayerKind(kind) ? getStreamingLayerKind(layer) : kind, layer, status: 'registered' };
}

/** Takes render data only at the render snapshot boundary. */
export function createSceneLayerRenderItem(
  record: SceneLayerRecord,
  resolvedFrameMatrix?: Float64Array
): SceneRenderItem | undefined {
  if (record.status === 'pending') return undefined;
  const { layer, kind } = record;
  const base = {
    layer,
    frameMatrix: resolvedFrameMatrix ?? getFrameWorldMatrixPrecise(layer),
    interactive: isInteractiveLayer(layer)
  };
  const item = assembleLayerRenderItem(kind, base);
  if (item) {
    const featureIds = captureLayerFeatureIds(kind, item);
    if (featureIds) item.featureIds = featureIds;
  }
  return item;
}

type LayerRenderDraft = SceneRenderItem & { featureIds?: SceneFeatureIdSnapshot };

function assembleLayerRenderItem(kind: registry.SceneLayerKind, base: RenderItemBase): LayerRenderDraft | undefined {
  const { layer } = base;
  if (kind === 'marker') return { ...base, data: markerLayers.take(layer), type: 'marker' };
  if (kind === 'label')
    return { data: labelLayers.take(layer), ...base, scaleUnit: layerUnit(layer, 'scaleUnit'), type: 'label' };
  return isStreamSceneLayerKind(kind) ? createStreamLayerRenderItem(kind, base) : createMeshLayerRenderItem(kind, base);
}

function createStreamLayerRenderItem(kind: registry.StreamSceneLayerKind, base: RenderItemBase): SceneRenderItem {
  const { layer } = base;
  const data = streamingLayers.take(layer);
  if (kind === 'point') {
    const shape = normalizePointShape(Reflect.get(layer, 'shape'));
    return {
      shape,
      softness: shape === 'circle' ? Math.min(1, layerNumber(layer, 'softness', 0)) : 0,
      minSize: layerNumber(layer, 'minSize', 0),
      maxSize: layerNumber(layer, 'maxSize', 0),
      sizes: getPointSizes(layer),
      data,
      ...base,
      size: layerNumber(layer, 'size', 3),
      sizeUnit: layerUnit(layer, 'sizeUnit'),
      type: 'point'
    };
  }
  if (kind === 'line') {
    const checkerboard = getGridlinesCheckerboard(layer);
    return {
      checkerboard: checkerboard?.count,
      data: checkerboard
        ? { ...data, opaque: data.ready && checkerboard.opaque, transparent: data.ready && checkerboard.transparent }
        : data,
      ...base,
      topology: data.topology,
      type: 'line',
      widthUnit: data.widthUnit
    };
  }
  return { ...base, data, type: 'triangle' };
}

function createMeshLayerRenderItem(kind: MeshLayerKind, base: RenderItemBase): MeshRenderItem | undefined {
  const { layer } = base;
  const data = layers[kind].take(layer);
  if (kind === 'body' && !data.ready) return undefined;
  return {
    data,
    ...base,
    instances: kind !== 'heightfield' && markerLayers.registered(layer) ? markerLayers.take(layer) : undefined,
    type: 'mesh'
  };
}

function captureLayerFeatureIds(
  kind: registry.SceneLayerKind,
  item: SceneRenderItem
): SceneFeatureIdSnapshot | undefined {
  const { layer } = item;
  if (item.type === 'marker') return markerLayers.takeFeatureIds(layer, getPickItemCount(item));
  if (item.type === 'mesh') {
    const featureId = getElementFeatureIdSnapshot(layer);
    if (kind === 'heightfield') return featureId;
    updateElementFeatureIdInactive(layer, !item.data.identityInstance && featureId !== undefined);
    return item.data.identityInstance ? featureId : markerLayers.takeFeatureIds(layer, getPickItemCount(item));
  }
  const source = item.type === 'label' ? labelLayers.getSource(layer) : streamingLayers.getSource(layer);
  return takeSceneFeatureIdSnapshot(source, getPickItemCount(item), layer);
}

export function layerNumber(
  layer: HTMLElement,
  name: 'size' | 'minSize' | 'maxSize' | 'softness',
  fallback: number
): number {
  const value: unknown = Reflect.get(layer, name);
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function layerUnit(layer: HTMLElement, name: 'scaleUnit' | 'sizeUnit'): 'pixel' | 'world' {
  return Reflect.get(layer, name) === 'world' ? 'world' : 'pixel';
}
