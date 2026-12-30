// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getElementFeatureId, updateElementFeatureIdInactive } from '../../interaction/element-feature-id.js';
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
  if (kind === 'marker') {
    const item = { ...base, data: markerLayers.take(layer), type: 'marker' } as const;
    return withFeatureIds(item, markerLayers.takeFeatureIds(layer, getPickItemCount(item)));
  }
  if (kind === 'label') {
    const item = {
      data: labelLayers.take(layer),
      ...base,
      scaleUnit: layerUnit(layer, 'scaleUnit'),
      type: 'label'
    } as const;
    return withFeatureIds(
      item,
      takeSceneFeatureIdSnapshot(labelLayers.getSource(layer), getPickItemCount(item), layer)
    );
  }
  return kind === 'point' || kind === 'line' || kind === 'triangle'
    ? createStreamLayerRenderItem(kind, base)
    : createMeshLayerRenderItem(kind, base);
}

function createStreamLayerRenderItem(kind: registry.StreamSceneLayerKind, base: RenderItemBase): SceneRenderItem {
  const { layer } = base;
  const data = streamingLayers.take(layer);
  let item: SceneRenderItem;
  if (kind === 'point') {
    const shape = normalizePointShape(Reflect.get(layer, 'shape'));
    item = {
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
  } else if (kind === 'line') {
    const checkerboard = getGridlinesCheckerboard(layer);
    item = {
      checkerboard: checkerboard?.count,
      data: checkerboard
        ? { ...data, opaque: data.ready && checkerboard.opaque, transparent: data.ready && checkerboard.transparent }
        : data,
      ...base,
      topology: data.topology,
      type: 'line',
      widthUnit: data.widthUnit
    };
  } else {
    item = { ...base, data, type: 'triangle' };
  }
  return withFeatureIds(
    item,
    takeSceneFeatureIdSnapshot(streamingLayers.getSource(layer), getPickItemCount(item), layer)
  );
}

function createMeshLayerRenderItem(kind: MeshLayerKind, base: RenderItemBase): MeshRenderItem | undefined {
  const { layer } = base;
  const data = layers[kind].take(layer);
  if (kind === 'body' && !data.ready) return undefined;
  const item: MeshRenderItem = {
    data,
    ...base,
    instances: kind !== 'heightfield' && markerLayers.registered(layer) ? markerLayers.take(layer) : undefined,
    type: 'mesh'
  };
  if (kind === 'heightfield') return withFeatureIds(item, takeSceneFeatureIdSnapshot(layer, getPickItemCount(item)));
  const identityInstance = item.data.identityInstance;
  updateElementFeatureIdInactive(layer, !identityInstance && getElementFeatureId(layer) !== undefined);
  const featureIds = identityInstance
    ? takeSceneFeatureIdSnapshot(layer, 1)
    : markerLayers.takeFeatureIds(layer, getPickItemCount(item));
  return withFeatureIds(item, featureIds);
}

function withFeatureIds<Item extends SceneRenderItem>(
  item: Item,
  featureIds: SceneFeatureIdSnapshot | undefined
): Item {
  return featureIds ? { ...item, featureIds } : item;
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
