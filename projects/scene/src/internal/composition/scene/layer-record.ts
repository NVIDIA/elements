// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getElementFeatureId, updateElementFeatureIdInactive } from '../../interaction/element-feature-id.js';
import { takeSceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import type { SceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import { isInteractiveLayer } from '../../interaction/target.js';
import { isBodyLayerRegistered, takeBodyLayerRenderData } from '../../layers/body/layer-state.js';
import { getGridlinesCheckerboard } from '../../layers/gridlines.js';
import {
  getHeightfieldLayerRenderData,
  isHeightfieldLayerRegistered,
  takeHeightfieldLayerRenderData
} from '../../layers/heightfield/layer-state.js';
import {
  getLabelLayerSource,
  isLabelLayerRegistered,
  takeLabelLayerRenderData
} from '../../layers/labels/layer-state.js';
import {
  isMarkerLayerRegistered,
  takeMarkerLayerFeatureIdSnapshot,
  takeMarkerLayerRenderData
} from '../../layers/markers/layer-state.js';
import { getMeshRenderData, isMeshLayerRegistered, takeMeshLayerRenderData } from '../../layers/mesh/layer-state.js';
import { getPointSizes, normalizePointShape } from '../../layers/points/data.js';
import { isPolygonLayerRegistered, takePolygonLayerRenderData } from '../../layers/polygon/layer-state.js';
import type * as registry from '../../layers/registry.js';
import { getSceneLayerSpec, isSceneBodyPart } from '../../layers/registry.js';
import {
  getStreamingLayerKind,
  getStreamingLayerSource,
  isStreamingLayerRegistered,
  takeStreamingLayerRenderData
} from '../../layers/streaming/layer-state.js';
import type { MeshRenderItem, SceneRenderItem } from '../../rendering/render-items.js';
import { getPickItemCount } from '../../rendering/render-items.js';
import { getFrameWorldMatrixPrecise } from '../frame/state.js';

interface LayerRecord<Kind extends registry.SceneLayerKind> {
  readonly kind: Kind;
  readonly layer: HTMLElement;
  readonly status: 'pending' | 'registered';
}

export type SceneLayerRecord = { [Kind in registry.SceneLayerKind]: LayerRecord<Kind> }[registry.SceneLayerKind];

const layerRegistration = {
  body: isBodyLayerRegistered,
  heightfield: isHeightfieldLayerRegistered,
  label: isLabelLayerRegistered,
  line: isStreamingLayerRegistered,
  marker: isMarkerLayerRegistered,
  mesh: isMeshLayerRegistered,
  point: isStreamingLayerRegistered,
  polygon: isPolygonLayerRegistered,
  triangle: isStreamingLayerRegistered
} satisfies Record<registry.SceneLayerKind, (layer: HTMLElement) => boolean>;

const meshCaptures = {
  body: { read: takeBodyLayerRenderData, take: takeBodyLayerRenderData },
  heightfield: { read: getHeightfieldLayerRenderData, take: takeHeightfieldLayerRenderData },
  mesh: { read: getMeshRenderData, take: takeMeshLayerRenderData },
  polygon: { read: takePolygonLayerRenderData, take: takePolygonLayerRenderData }
} satisfies Record<
  registry.MeshSceneLayerKind | 'heightfield',
  Record<'read' | 'take', (layer: HTMLElement) => MeshRenderItem['data']>
>;

/** Query published geometry without taking the renderer's pending uploads. */
export function readMeshLayerData(layer: HTMLElement, kind: keyof typeof meshCaptures): MeshRenderItem['data'] {
  return meshCaptures[kind].read(layer);
}

/** Resolves one supported layer to a closed pending or registered record. */
export function resolveSceneLayer(layer: HTMLElement): SceneLayerRecord | undefined {
  const spec = getSceneLayerSpec(layer.localName);
  if (!spec || isSceneBodyPart(layer)) return undefined;
  if (!layerRegistration[spec.kind](layer)) return { kind: spec.kind, layer, status: 'pending' };
  return { kind: spec.family === 'stream' ? getStreamingLayerKind(layer) : spec.kind, layer, status: 'registered' };
}

/** Takes render data only at the render snapshot boundary. */
export function createSceneLayerRenderItem(
  record: SceneLayerRecord,
  resolvedFrameMatrix?: Float64Array
): SceneRenderItem | undefined {
  if (record.status === 'pending') return undefined;
  const { layer, kind } = record;
  const frameMatrix = resolvedFrameMatrix ?? getFrameWorldMatrixPrecise(layer);
  const interactive = isInteractiveLayer(layer);
  if (kind === 'marker') {
    const item = { data: takeMarkerLayerRenderData(layer), frameMatrix, interactive, layer, type: 'marker' } as const;
    return withFeatureIds(item, takeMarkerLayerFeatureIdSnapshot(layer, getPickItemCount(item)));
  }
  if (kind === 'label') {
    const item = {
      data: takeLabelLayerRenderData(layer),
      frameMatrix,
      interactive,
      layer,
      scaleUnit: layerUnit(layer, 'scaleUnit'),
      type: 'label'
    } as const;
    return withFeatureIds(item, takeSceneFeatureIdSnapshot(getLabelLayerSource(layer), getPickItemCount(item), layer));
  }
  return kind === 'point' || kind === 'line' || kind === 'triangle'
    ? createStreamLayerRenderItem(record, frameMatrix, interactive)
    : createMeshLayerRenderItem(record, frameMatrix, interactive);
}

function createStreamLayerRenderItem(
  { layer, kind }: LayerRecord<registry.StreamSceneLayerKind>,
  frameMatrix: Float64Array,
  interactive: boolean
): SceneRenderItem {
  const data = takeStreamingLayerRenderData(layer);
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
      frameMatrix,
      interactive,
      layer,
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
      frameMatrix,
      interactive,
      layer,
      topology: data.topology,
      type: 'line',
      widthUnit: data.widthUnit
    };
  } else {
    item = { data, frameMatrix, interactive, layer, type: 'triangle' };
  }
  return withFeatureIds(
    item,
    takeSceneFeatureIdSnapshot(getStreamingLayerSource(layer), getPickItemCount(item), layer)
  );
}

function createMeshLayerRenderItem(
  { layer, kind }: LayerRecord<keyof typeof meshCaptures>,
  frameMatrix: Float64Array,
  interactive: boolean
): MeshRenderItem | undefined {
  const data = meshCaptures[kind].take(layer);
  if (kind === 'body' && !data.ready) return undefined;
  const item: MeshRenderItem = {
    data,
    frameMatrix,
    instances: kind !== 'heightfield' && isMarkerLayerRegistered(layer) ? takeMarkerLayerRenderData(layer) : undefined,
    interactive,
    layer,
    type: 'mesh'
  };
  if (kind === 'heightfield') return withFeatureIds(item, takeSceneFeatureIdSnapshot(layer, getPickItemCount(item)));
  const identityInstance = item.data.identityInstance;
  updateElementFeatureIdInactive(layer, !identityInstance && getElementFeatureId(layer) !== undefined);
  const featureIds = identityInstance
    ? takeSceneFeatureIdSnapshot(layer, 1)
    : takeMarkerLayerFeatureIdSnapshot(layer, getPickItemCount(item));
  return withFeatureIds(item, featureIds);
}

export function isTechnicallyPickableLayer(record: SceneLayerRecord): boolean {
  return record.status === 'registered';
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
