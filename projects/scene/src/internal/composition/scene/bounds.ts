// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { lineJoinCount, lineSegmentCount } from '../../algorithms/line-topology.js';
import { labelLayers } from '../../layers/labels/layer-state.js';
import { markerLayers, type MarkerLayerRenderData } from '../../layers/markers/layer-state.js';
import { getMeshLocalBounds } from '../../layers/mesh/bounds.js';
import { getPointSizes } from '../../layers/points/data.js';
import { SCENE_LAYER_SELECTOR, type MeshSceneLayerKind, type StreamSceneLayerKind } from '../../layers/registry.js';
import { streamingLayers, type StreamingLayerRenderData } from '../../layers/streaming/layer-state.js';
import { PreparedAffineTransform } from '../../math/affine-transform.js';
import { BoundsAccumulator, type SceneBounds } from '../../math/bounds.js';
import { composeMat4Into, multiplyMat4Into } from '../../math/mat4.js';
import { POLYLINE_MITER_LIMIT } from '../../math/polyline.js';
import { PRIMITIVE_BOUNDS } from '../../math/primitive-bounds.js';
import type { Matrix4, PreciseMat4, Quaternion, Vec3 } from '../../math/types.js';
import {
  LABEL,
  LINE_VERTEX,
  MARKER,
  POINT,
  TRIANGLE_VERTEX,
  markerOffset,
  lineOffset
} from '../../records/layouts/built-ins.js';
import { FrameEvaluation } from '../frame/state.js';
import { layerNumber, layerUnit, readMeshLayerData, resolveSceneLayer, type SceneLayerRecord } from './layer-record.js';

export interface SceneBoundsQueryOptions {
  /** Layers or ancestor containers whose scene-owned geometry contributes. */
  readonly content: Iterable<Element>;
  /** Elements and subtrees omitted from the selection. */
  readonly exclude?: Iterable<Element>;
  /** Opts in to including layers beneath hidden attributes. */
  readonly includeHidden?: boolean;
}

interface LayerBoundsParameters {
  readonly sizes?: Float32Array;
  readonly divisor?: number;
  readonly frame: PreciseMat4;
  readonly radius: number;
}

interface LayerBoundsCacheEntry extends LayerBoundsParameters {
  readonly bounds: BoundsAccumulator;
  readonly version: number;
}

const layerBoundsCache = new WeakMap<HTMLElement, LayerBoundsCacheEntry>();
const STREAM_STRIDES = { point: POINT.stride, line: LINE_VERTEX.stride, triangle: TRIANGLE_VERTEX.stride };

/** Queries published captures without taking a renderer snapshot or draining uploads. */
export function getSceneBounds(scene: HTMLElement, options: SceneBoundsQueryOptions): SceneBounds | null {
  const content = ownedElements(scene, options.content);
  const excluded = ownedElements(scene, options.exclude);
  const frames = new FrameEvaluation();
  const bounds = new BoundsAccumulator();
  for (const layer of scene.querySelectorAll<HTMLElement>(SCENE_LAYER_SELECTOR)) {
    if (layer.closest('nve-scene') !== scene || (!options.includeHidden && layer.closest('[hidden]'))) continue;
    if (!content.some(root => root.contains(layer)) || excluded.some(root => root.contains(layer))) continue;
    const record = resolveSceneLayer(layer);
    if (record?.status !== 'registered') continue;
    const matrix = frames.getWorldMatrix(layer);
    if (matrix) includeLayer(bounds, record, matrix);
  }
  return bounds.bounds;
}

function ownedElements(scene: HTMLElement, elements: Iterable<Element> = []): Element[] {
  const result = new Set<Element>();
  for (const element of elements) {
    if (!(element instanceof Element) || element.closest('nve-scene') !== scene) {
      throw new TypeError('Bounds selections must belong to this scene.');
    }
    result.add(element);
  }
  return [...result];
}

function includeLayer(bounds: BoundsAccumulator, record: SceneLayerRecord, frame: PreciseMat4): void {
  const { layer, kind } = record;
  if (kind === 'marker') {
    const data = markerLayers.read(layer);
    includeCachedLayerBounds(bounds, layer, {
      data,
      frame,
      radius: 0,
      scan: target => includeInstances(target, { data, frame, geometry: PRIMITIVE_BOUNDS[data.kind] })
    });
  } else if (kind === 'label') {
    const data = labelLayers.read(layer);
    if (data.ready && data.bytes) {
      includePositions(bounds, { bytes: data.bytes, count: data.count, frame, stride: LABEL.stride, radius: 0 });
    }
  } else if (kind === 'point' || kind === 'line' || kind === 'triangle') {
    includeStream(bounds, record, frame);
  } else includeMesh(bounds, record, frame);
}

function includeStream(
  bounds: BoundsAccumulator,
  record: Extract<SceneLayerRecord, { kind: StreamSceneLayerKind }>,
  frame: PreciseMat4
): void {
  const data = streamingLayers.read(record.layer);
  if (!data.ready || !data.bytes) return;
  const { layer, kind } = record;
  const stride = data.planar ? 12 : STREAM_STRIDES[kind];
  const positions = { bytes: data.bytes, count: data.count, frame, stride, radius: 0 };
  if (kind !== 'point') {
    if (kind === 'line') {
      if (!lineSegmentCount(data.count, data.topology)) return;
      positions.radius = lineRadius(data);
    }
    return includePositions(bounds, positions);
  }
  const divisor = Reflect.get(layer, 'shape') === 'circle' ? 2 : Math.SQRT2;
  if (layerUnit(layer, 'sizeUnit') === 'world') positions.radius = layerNumber(layer, 'size', 3) / divisor;
  const sizes = pointSizes(layer, positions.radius);
  includeCachedLayerBounds(bounds, layer, {
    data,
    frame,
    radius: positions.radius,
    sizes,
    divisor,
    scan: target =>
      sizes ? includeSizedPoints(target, { ...positions, sizes, divisor }) : includePositions(target, positions)
  });
}

function pointSizes(layer: HTMLElement, radius: number) {
  return radius > 0 ? getPointSizes(layer) : undefined;
}

function includeCachedLayerBounds(
  bounds: BoundsAccumulator,
  layer: HTMLElement,
  options: LayerBoundsParameters & {
    readonly data: MarkerLayerRenderData | StreamingLayerRenderData;
    readonly scan: (target: BoundsAccumulator) => void;
  }
): void {
  const { data, frame, radius, sizes, divisor, scan } = options;
  if (!data.ready || !data.bytes || data.count === 0) return;
  const cached = layerBoundsCache.get(layer);
  if (
    cached &&
    cached.version === data.version &&
    cached.radius === radius &&
    cached.sizes === sizes &&
    cached.divisor === divisor &&
    frame.every((value, index) => Object.is(value, cached.frame[index]))
  ) {
    bounds.merge(cached.bounds);
    return;
  }
  const layerBounds = new BoundsAccumulator();
  scan(layerBounds);
  // Published versions cover source replacements and count changes without retaining captured bytes.
  layerBoundsCache.set(layer, { bounds: layerBounds, frame, radius, sizes, divisor, version: data.version });
  bounds.merge(layerBounds);
}

function lineRadius(data: StreamingLayerRenderData): number {
  if (data.widthUnit !== 'world' || !data.bytes) return 0;
  const view = new DataView(data.bytes.buffer, data.bytes.byteOffset, data.bytes.byteLength);
  let width = 0;
  for (let index = 0; index < data.count; index++)
    width = Math.max(width, view.getFloat32(index * LINE_VERTEX.stride + lineOffset.width, true));
  const halfWidth = width * 0.5;
  return halfWidth * (lineJoinCount(data.count, data.topology) > 0 ? POLYLINE_MITER_LIMIT : 1);
}

interface PackedPositions {
  readonly bytes: Uint8Array;
  readonly count: number;
  readonly frame: Matrix4;
  readonly stride: number;
  readonly radius: number;
}

function includeSizedPoints(
  bounds: BoundsAccumulator,
  options: PackedPositions & { readonly sizes: Float32Array; readonly divisor: number }
): void {
  const { bytes, sizes, stride, count, frame, divisor, radius } = options;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const transform = new PreparedAffineTransform(frame);
  const position: Vec3 = [0, 0, 0];
  for (let index = 0; index < count; index++) {
    readFloats(view, index * stride, position);
    transform.writePosition(position, 0, position, 0);
    const size = sizes[index];
    bounds.include(position, size === undefined ? radius : size / divisor);
  }
}

function includePositions(bounds: BoundsAccumulator, options: PackedPositions): void {
  const { bytes } = options;
  if (!options.count) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const transform = new PreparedAffineTransform(options.frame);
  // Transform each vertex for tight rotated bounds. The common radius only needs to expand the extrema.
  const { minimum, maximum } = scanPositions(view, transform, options);
  bounds.include(minimum, options.radius);
  bounds.include(maximum, options.radius);
}

function scanPositions(
  view: DataView,
  transform: PreparedAffineTransform,
  { count, stride }: { count: number; stride: number }
): SceneBounds {
  const position: Vec3 = [0, 0, 0];
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let offset = 0; offset < count * stride; offset += stride) {
    position[0] = view.getFloat32(offset, true);
    position[1] = view.getFloat32(offset + 4, true);
    position[2] = view.getFloat32(offset + 8, true);
    transform.writePosition(position, 0, position, 0);
    minX = Math.min(minX, position[0]);
    minY = Math.min(minY, position[1]);
    minZ = Math.min(minZ, position[2]);
    maxX = Math.max(maxX, position[0]);
    maxY = Math.max(maxY, position[1]);
    maxZ = Math.max(maxZ, position[2]);
  }
  return { minimum: [minX, minY, minZ], maximum: [maxX, maxY, maxZ] };
}

function includeInstances(
  bounds: BoundsAccumulator,
  options: { readonly data: MarkerLayerRenderData; readonly geometry: SceneBounds; readonly frame: Matrix4 }
): void {
  const { data, geometry, frame } = options;
  if (!data.ready || !data.bytes) return;
  const view = new DataView(data.bytes.buffer, data.bytes.byteOffset, data.bytes.byteLength);
  const position: Vec3 = [0, 0, 0];
  const orientation: Quaternion = [0, 0, 0, 1];
  const scale: Vec3 = [1, 1, 1];
  const local = new Float64Array(16);
  const world = new Float64Array(16);
  for (let index = 0; index < data.count; index++) {
    const offset = index * MARKER.stride;
    readFloats(view, offset + markerOffset.position, position);
    readFloats(view, offset + markerOffset.orientation, orientation);
    readFloats(view, offset + markerOffset.scale, scale);
    composeMat4Into(position, orientation, scale, local);
    bounds.includeBox(geometry, multiplyMat4Into(frame, local, world));
  }
}

function readFloats(view: DataView, byteOffset: number, target: number[]): void {
  for (let index = 0; index < target.length; index++) target[index] = view.getFloat32(byteOffset + index * 4, true);
}

function includeMesh(
  bounds: BoundsAccumulator,
  { layer, kind }: Extract<SceneLayerRecord, { kind: MeshSceneLayerKind | 'heightfield' }>,
  frame: Matrix4
): void {
  const data = readMeshLayerData(layer, kind);
  if (!data.ready) return;
  const geometry = getMeshLocalBounds(data);
  if (!geometry) return;
  if (data.identityInstance) bounds.includeBox(geometry, frame);
  else includeInstances(bounds, { data: markerLayers.read(layer), geometry, frame });
}
