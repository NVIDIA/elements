// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { lineSegmentCount, type LineTopology } from '../algorithms/line-topology.js';
import { OPAQUE_ALPHA_TOLERANCE } from '../color/alpha.js';
import type { SceneFeatureIdSnapshot } from '../interaction/feature-ids.js';
import type { LabelScaleUnit } from '../layers/labels/data.js';
import type { LabelLayerRenderData } from '../layers/labels/layer-state.js';
import type { LineWidthUnit } from '../layers/lines/data.js';
import type { MarkerLayerRenderData } from '../layers/markers/layer-state.js';
import type { MeshRenderData } from '../layers/mesh/render-data.js';
import type { PointShape, PointSizeUnit } from '../layers/points/data.js';
import type { StreamingLayerRenderData as StreamLayerRenderData } from '../layers/streaming/layer-state.js';
import type { Matrix4 } from '../math/types.js';

export interface FrameViewport {
  readonly pixelRatio: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface RenderItemBase {
  /** Effective frame and layer opacity. Omission preserves the original source alpha. */
  readonly opacity?: number;
  readonly featureIds?: SceneFeatureIdSnapshot;
  readonly frameMatrix: Matrix4;
  readonly interactive: boolean;
  readonly layer: HTMLElement;
}

interface RenderItem<Kind extends string, Data> extends RenderItemBase {
  readonly data: Data;
  readonly type: Kind;
}

export type MarkerRenderItem = RenderItem<'marker', MarkerLayerRenderData>;

export interface PointRenderItem extends RenderItem<'point', StreamLayerRenderData> {
  /** CSS pixels or world units, as selected by sizeUnit. */
  readonly size: number;
  readonly sizeUnit: PointSizeUnit;
  readonly shape?: PointShape;
  readonly softness?: number;
  readonly minSize?: number;
  readonly maxSize?: number;
  readonly sizes?: Float32Array;
}

export interface LineRenderItem extends RenderItem<'line', StreamLayerRenderData> {
  /** Cell count from the origin to each edge of a procedural checkerboard. */
  readonly checkerboard?: number;
  readonly topology: LineTopology;
  readonly widthUnit: LineWidthUnit;
}

export type TriangleRenderItem = RenderItem<'triangle', StreamLayerRenderData>;

export interface LabelRenderItem extends RenderItem<'label', LabelLayerRenderData> {
  readonly scaleUnit: LabelScaleUnit;
}

/** A mesh keeps geometry planar until the lazy mesh renderer uploads it. */
export interface MeshRenderItem extends RenderItem<'mesh', MeshRenderData> {
  readonly instances: MarkerLayerRenderData | undefined;
}

export type StreamRenderItem = LineRenderItem | PointRenderItem | TriangleRenderItem;

export type SceneRenderItem = LabelRenderItem | MarkerRenderItem | MeshRenderItem | StreamRenderItem;

export function isStreamRenderItem(item: SceneRenderItem): item is StreamRenderItem {
  return item.type === 'line' || item.type === 'point' || item.type === 'triangle';
}

/** Leave room for interpolation error on either side of the shader's opaque threshold. */
export function withOpacity(item: SceneRenderItem, opacity: number): SceneRenderItem {
  return opacity >= 1 - 2 * OPAQUE_ALPHA_TOLERANCE ? item : { ...item, opacity };
}

export function markerOutlinePassIsVisible(item: SceneRenderItem, transparent: boolean): item is MarkerRenderItem {
  if (item.type !== 'marker' || item.data.kind !== 'cube' || item.opacity === 0) return false;
  if ((item.opacity ?? 1) < 1) return transparent && item.data.outlineVisible;
  return transparent ? item.data.outlineTransparent : item.data.outlineOpaque;
}

function isPickableItem(item: SceneRenderItem): boolean {
  return item.opacity !== 0 && (item.type === 'marker' || item.type === 'mesh' || item.data.pickable);
}

export function isInteractiveItem(item: SceneRenderItem): boolean {
  return item.interactive && isPickableItem(item);
}

export function hasPickTargets(items: readonly SceneRenderItem[]): boolean {
  return items.some(item => isPickableItem(item) && getPickItemCount(item) > 0);
}

export function isTransparentItem(item: SceneRenderItem): boolean {
  if (item.opacity === 0) return false;
  const faded = (item.opacity ?? 1) < 1;
  if (faded && hasOpaqueSource(item)) return true;
  if (item.type === 'marker')
    return item.data.transparent || item.data.outlineTransparent || (faded && item.data.outlineOpaque);
  if (hasTranslucentPointEdge(item)) return true;
  return hasTransparentSource(item);
}

function hasTranslucentPointEdge(item: SceneRenderItem): boolean {
  return item.type === 'point' && item.data.opaque && (item.softness ?? 0) > 0;
}

function hasTransparentSource(item: SceneRenderItem): boolean {
  if (item.type === 'mesh' && !item.data.identityInstance) {
    return item.instances?.transparent === true || (item.instances?.opaque === true && item.data.transparent);
  }
  return item.data.transparent;
}

/** Texture and material alpha can reduce instance opacity but cannot increase it. */
export function isOpaqueItem(item: SceneRenderItem): boolean {
  return (item.opacity ?? 1) === 1 && hasOpaqueSource(item);
}

function hasOpaqueSource(item: SceneRenderItem): boolean {
  return item.type === 'mesh' ? item.data.identityInstance || item.instances?.opaque === true : item.data.opaque;
}

export function pointPipeline(item: PointRenderItem): 'point' | 'styledPoint' | 'sizedPoint' {
  if (item.sizes) return 'sizedPoint';
  return item.shape === 'circle' || item.minSize || item.maxSize ? 'styledPoint' : 'point';
}

export function getPickItemCount(item: SceneRenderItem): number {
  if (item.type === 'mesh') return item.data.identityInstance ? 1 : (item.instances?.count ?? 0);
  if (item.type === 'line') return lineSegmentCount(item.data.count, item.topology);
  return item.type === 'triangle' ? item.data.count / 3 : item.data.count;
}

/** Assigns the IDs shared by GPU draws and CPU decoding in snapshot order. Zero is the background. */
export function forEachPickRange(
  items: readonly SceneRenderItem[],
  visit: (item: SceneRenderItem, firstId: number, count: number) => void
): void {
  let firstId = 1;
  for (const item of items) {
    if (!isPickableItem(item)) continue;
    const count = getPickItemCount(item);
    visit(item, firstId, count);
    firstId += count;
  }
}

export function itemRequiresGeometry(item: SceneRenderItem): boolean {
  return item.data.ready && (item.type === 'mesh' ? getPickItemCount(item) : item.data.count) > 0;
}
