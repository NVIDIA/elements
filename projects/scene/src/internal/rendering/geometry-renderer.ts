// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import type * as gpu from '../gpu/platform.js';
import {
  supportsSceneGeometryRendering,
  supportsSceneGPUCompute,
  supportsSceneGPUIndexedDrawPass
} from '../gpu/platform.js';
import { writeSharedInstanceBufferRanges } from '../gpu/shared-instance-buffer.js';
import { createUploadedBuffer } from '../gpu/uploaded-buffer.js';
import type { LabelRenderer } from '../layers/labels/renderer.js';
import { MarkerBoundsClassifier } from '../layers/markers/bounds.js';
import {
  destroyMarkerCompactionResources,
  MarkerCompactor,
  markerCompactionIsEligible,
  writeMarkerCompactionUniforms,
  type MarkerCompactionResources
} from '../layers/markers/compaction.js';
import type { MarkerGeometry, MarkerPipelines } from '../layers/markers/pipelines.js';
import type { MeshRenderer, MeshRendererDevice } from '../layers/mesh/renderer.js';
import type { FrustumRelation } from '../math/frustum.js';
import { multiplyMat4Into, multiplyPreciseMat4, writeMat4ToFloat32 } from '../math/mat4.js';
import { POLYLINE_JOIN_VERTEX_COUNT } from '../math/polyline.js';
import type { PrimitiveKind } from '../math/primitive-geometry.js';
import { createPerspectiveMatrix } from '../math/projection.js';
import type { Matrix4 } from '../math/types.js';
import { readInBounds } from '../structures/dense-array.js';
import { createDeferredResource, DeferredResourceTask, type DeferredResource } from './deferred-resource.js';
import type { PipelinePair } from './geometry-pipelines.js';
import {
  getActivePartitionRecordCount,
  getInstanceAllocation,
  getPartitionPickId,
  getPickUniformOffset,
  partitionHasActiveRecords,
  writeInstancePartitionUniforms,
  type ConnectedLineDrawPartition,
  type InstanceAllocation
} from './instance-partitions.js';
import { writeFrameNormalTransform } from './lighting.js';
import { canRetainEmptyLine, getInitializedLineBytes, writeLineInstance } from './line-resources.js';
import type * as bindings from './partition-resources.js';
import {
  acquirePartitionedStorage,
  DEFAULT_LAYER_UNIFORM_LENGTH,
  destroyPartitionUniformResources,
  getStorageBindGroups,
  writeChangedPartitionUniforms
} from './partition-resources.js';
import type { PickPipelines } from './picking/pipelines.js';
import { PICK_UNIFORM_OFFSETS } from './picking/uniform-offsets.js';
import {
  forEachPickRange,
  isCheckerboardRenderItem,
  isCubeMarkerRenderItem,
  isLabelRenderItem,
  isMarkerRenderItem,
  isMeshRenderItem,
  isOpaqueItem,
  isStreamRenderItem,
  isTransparentItem,
  itemRequiresGeometry,
  markerOutlinePassIsVisible,
  pointPipeline,
  type MarkerRenderItem,
  type SceneRenderItem,
  type StreamRenderItem
} from './render-items.js';
import type { StreamPipelines } from './stream-pipelines.js';
import { drawPoints, updatePointSizes, writeStreamUniforms, type PointSizeResources } from './stream-resources.js';

const BUFFER_INDEX = 0x10;
const BUFFER_VERTEX = 0x20;

export type GeometryDevice = gpu.SceneGeometryDevice;

type StorageRenderItem = MarkerRenderItem | StreamRenderItem;

interface InstanceDraw extends bindings.StorageBindings {
  readonly indirect?: { readonly buffer: gpu.SceneGPUBuffer; readonly offset: number };
}

interface GeometryResources extends IndexedGeometryResources {
  readonly outline?: IndexedGeometryResources;
}

interface IndexedGeometryResources {
  readonly index: gpu.SceneGPUBuffer;
  readonly indexCount: number;
  readonly vertex: gpu.SceneGPUBuffer;
}

interface LayerResources extends bindings.PartitionedStorage, PointSizeResources {
  readonly allocationKey: string;
  compactOpaqueBindGroups: WeakMap<gpu.SceneGPURenderPipeline, bindings.LayerBindGroups>;
  compactTransparentBindGroups: WeakMap<gpu.SceneGPURenderPipeline, bindings.LayerBindGroups>;
  compaction?: MarkerCompactionResources;
  compactionReady: boolean;
  frustumRelation: FrustumRelation;
  linePartitions?: readonly ConnectedLineDrawPartition[];
  lineUploadedByteLength?: number;
}

interface MarkerResources {
  readonly createMarkerGeometry: (kind: PrimitiveKind) => MarkerGeometry;
  readonly pipelines: MarkerPipelines;
}

export class GeometryRenderer {
  #canvas?: HTMLCanvasElement;
  #cssViewport?: { readonly height: number; readonly width: number };
  #device?: GeometryDevice;
  #format?: string;
  #generation = 0;
  readonly #geometries = new Map<PrimitiveKind, GeometryResources>();
  readonly #layers = new Map<HTMLElement, LayerResources>();
  readonly #labelTask = new DeferredResourceTask<LabelRenderer>();
  readonly #markerTask = new DeferredResourceTask<MarkerResources>();
  #markerCompactor?: MarkerCompactor;
  #markerCompactionDisabled = false;
  readonly #markerBoundsClassifier = new MarkerBoundsClassifier();
  readonly #meshTask = new DeferredResourceTask<MeshRenderer>();
  #pickIdScratch = new Uint32Array(1);
  readonly #streamTask = new DeferredResourceTask<StreamPipelines>();
  readonly #lineUniformScratch = new Float32Array(48);
  readonly #uniformScratch = new Float32Array(DEFAULT_LAYER_UNIFORM_LENGTH);
  readonly #matrixScratch = new Float64Array(16);
  #failure?: unknown;
  readonly #onFailure: (error: unknown) => void;
  readonly #requestRender: () => void;

  constructor(requestRender: () => void, onFailure: (error: unknown) => void = () => undefined) {
    this.#requestRender = requestRender;
    this.#onFailure = onFailure;
  }

  get active(): boolean {
    return this.#device !== undefined;
  }

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGPUDevice, format: string): void {
    this.disconnect();
    if (!supportsSceneGeometryRendering(device)) return;
    this.#canvas = canvas;
    this.#device = device;
    this.#format = format;
  }

  disconnect(): void {
    this.#resetDeferredPipelines();
    this.#destroyResources();
    this.#canvas = undefined;
    this.#cssViewport = undefined;
    this.#device = undefined;
    this.#format = undefined;
    this.#failure = undefined;
  }

  prepare(items: readonly SceneRenderItem[], viewProjection?: Matrix4): Matrix4 | undefined {
    const canvas = this.#canvas;
    if (!this.#device || !canvas) return undefined;
    this.#cssViewport = undefined;
    this.#pruneLayerResources(items);
    const projection = viewProjection ?? createDefaultViewProjection(canvas.width / canvas.height);
    const pixelRatio = items.some(item => !isMarkerRenderItem(item) && !isMeshRenderItem(item))
      ? this.#canvasPixelRatio()
      : 1;
    for (const item of items) this.#prepareItem(item, projection, pixelRatio);
    this.#loadItemPipelines(items);
    return projection;
  }

  readyFor(items: readonly SceneRenderItem[], currentItems: readonly SceneRenderItem[] = items): boolean {
    this.#loadItemPipelines(items);
    if (this.#failure !== undefined) return false;
    const currentByLayer = new Map(currentItems.map(item => [item.layer, item]));
    return items.filter(itemRequiresGeometry).every(item => {
      const current = currentByLayer.get(item.layer);
      if (isLabelRenderItem(item)) return this.#labelsReady(current);
      if (isMarkerRenderItem(item)) return this.#markerTask.value !== undefined;
      if (isMeshRenderItem(item)) return this.#meshesReady(current);
      return this.#streamTask.value !== undefined;
    });
  }

  #labelsReady(item: SceneRenderItem | undefined): boolean {
    if (!this.#labelTask.value) return false;
    return !item || (isLabelRenderItem(item) && this.#labelTask.value.readyFor(item));
  }

  #meshesReady(item: SceneRenderItem | undefined): boolean {
    if (!this.#meshTask.value) return false;
    return !item || (isMeshRenderItem(item) && this.#meshTask.value.readyFor(item));
  }

  getPreparedCssViewport(): { readonly height: number; readonly width: number } | undefined {
    return this.#cssViewport;
  }

  encodeCompaction(encoder: gpu.SceneGPUCommandEncoder, items: readonly SceneRenderItem[]): void {
    const compactor = this.#markerCompactor;
    if (compactor) {
      for (const item of items) {
        if (!isMarkerRenderItem(item) || item.opacity === 0) continue;
        const resources = this.#layers.get(item.layer);
        const geometry = this.#geometries.get(item.data.kind);
        if (!resources?.compaction || resources.frustumRelation !== 'intersecting' || !geometry) continue;
        resources.compactionReady = compactor.encode({
          count: item.data.count,
          encoder,
          indexCount: geometry.indexCount,
          resources: resources.compaction
        });
      }
    }
    this.#meshTask.value?.encodeCompute(encoder);
  }

  drawItems(pass: gpu.SceneGPURenderPass, items: readonly SceneRenderItem[], transparent: boolean): void {
    if (!this.#device || !supportsSceneGPUIndexedDrawPass(pass)) return;
    for (const item of items) {
      if (transparent ? isTransparentItem(item) : isOpaqueItem(item)) this.#drawItem(pass, item, transparent);
    }
    this.#drawVisibleOutlines(pass, items, transparent);
  }

  drawPickItems(pass: gpu.SceneGPURenderPass, items: readonly SceneRenderItem[], pipelines: PickPipelines): void {
    if (!supportsSceneGPUIndexedDrawPass(pass) || !this.#device) return;
    forEachPickRange(items, (item, pickId) => {
      const transparent = isTransparentItem(item);
      this.#drawPickItem({ item, pass, pickId, pipelines, transparent });
    });
  }

  #pruneLayerResources(items: readonly SceneRenderItem[]): void {
    const liveLayers = new Set(items.map(item => item.layer));
    for (const [layer, resources] of this.#layers) {
      if (!liveLayers.has(layer)) {
        destroyLayerResources(resources);
        this.#layers.delete(layer);
      }
    }
    this.#meshTask.value?.prune(liveLayers);
    this.#labelTask.value?.prune(liveLayers);
  }

  // eslint-disable-next-line complexity, max-statements -- Each render-item family has an isolated preparation branch.
  #prepareItem(item: SceneRenderItem, projection: Matrix4, pixelRatio: number): void {
    if (isLabelRenderItem(item)) {
      const canvas = this.#canvas;
      if (canvas) {
        this.#labelTask.value?.prepare(item, projection, {
          pixelRatio,
          viewportHeight: canvas.height,
          viewportWidth: canvas.width
        });
      }
      return;
    }
    if (isMeshRenderItem(item)) {
      this.#meshTask.value?.prepare(item, projection);
      return;
    }
    if (item.data.count === 0) {
      // A planar replacement supplies both active planes on refill, even after an empty scan.
      if (item.type === 'point' && item.data.planar && item.data.ready && item.data.countLimit !== 0) return;
      const resources = this.#layers.get(item.layer);
      if (item.type === 'line' && canRetainEmptyLine(item, resources) && this.#ensureLayerResources(item)) return;
      if (resources) destroyLayerResources(resources);
      this.#layers.delete(item.layer);
      return;
    }
    const bytes = item.data.bytes;
    if (!this.#device || !bytes || !item.data.ready || bytes.byteLength === 0) return;
    if (isMarkerRenderItem(item)) this.#ensureGeometry(item.data.kind);
    const resources = this.#ensureLayerResources(item);
    if (!resources) return;
    if (item.type === 'point') updatePointSizes(this.#device, resources, item.sizes);
    this.#writeLayerUniforms(resources, item, { pixelRatio, projection });
    resources.compactionReady = false;
    if (isMarkerRenderItem(item)) {
      resources.frustumRelation = this.#markerBoundsClassifier.classify(item.data.bounds, projection, item.frameMatrix);
      this.#prepareMarkerCompaction(resources, item);
    }
  }

  #writeLayerUniforms(
    resources: LayerResources,
    item: StorageRenderItem,
    frame: { readonly pixelRatio: number; readonly projection: Matrix4 }
  ): void {
    // Write item-wide values once; each partition only overwrites its own fields.
    const uniforms = this.#writeItemUniforms(item, frame);
    for (let index = 0; index < resources.instance.partitions.length; index += 1) {
      const partition = readInBounds(resources.partitions, index);
      if (isMarkerRenderItem(item)) {
        if (!partitionHasActiveRecords(item, partition)) break;
        uniforms[32] = getActivePartitionRecordCount(item.data.count, partition);
      } else {
        writeInstancePartitionUniforms(uniforms, {
          item,
          line: resources.linePartitions?.[index],
          recordCount: resources.lineUploadedByteLength === undefined ? partition.recordCount : item.data.count
        });
      }
      writeChangedPartitionUniforms(this.#device, partition, uniforms);
    }
  }

  #writeItemUniforms(
    item: StorageRenderItem,
    frame: { readonly pixelRatio: number; readonly projection: Matrix4 }
  ): Float32Array {
    const uniforms = item.type === 'line' ? this.#lineUniformScratch : this.#uniformScratch;
    uniforms.fill(0);
    writeMat4ToFloat32(uniforms, multiplyMat4Into(frame.projection, item.frameMatrix, this.#matrixScratch));
    if (isMarkerRenderItem(item)) {
      writeFrameNormalTransform(uniforms, item.frameMatrix);
      writeMarkerCompactionUniforms(uniforms, item.data.kind, item.opacity);
    } else {
      writeStreamUniforms(uniforms, item, { pixelRatio: frame.pixelRatio, canvas: this.#canvas });
    }
    return uniforms;
  }

  #canvasPixelRatio(): number {
    const canvas = this.#canvas;
    if (!canvas) return 1;
    const rect = canvas.getBoundingClientRect();
    const cssWidth = rect.width;
    this.#cssViewport = { height: rect.height, width: rect.width };
    return cssWidth > 0 ? canvas.width / cssWidth : 1;
  }

  #ensureGeometry(kind: PrimitiveKind): GeometryResources | undefined {
    const device = this.#device;
    if (!device) return undefined;
    const existing = this.#geometries.get(kind);
    if (existing) return existing;
    const geometry = this.#markerTask.value?.createMarkerGeometry(kind);
    if (!geometry) return undefined;
    const resources = createMarkerGeometryResources(device, geometry);
    this.#geometries.set(kind, resources);
    return resources;
  }

  #ensureLayerResources(item: StorageRenderItem): LayerResources | undefined {
    const device = this.#device;
    const bytes = item.data.bytes;
    if (!device || !bytes) return undefined;
    const resources = this.#layers.get(item.layer);
    const allocation = getInstanceAllocation(item, device, resources?.instance);
    if (
      !resources ||
      resources.allocationKey !== allocation.key ||
      (resources.instance.bytes !== bytes && !resources.instance.tryReassign(bytes))
    ) {
      if (item.data.count === 0) return undefined;
      return this.#replaceLayerResources({ allocation, bytes, device, item, resources });
    }
    if (item.type === 'line') writeLineInstance({ bytes, device, draws: allocation.linePartitions, item, resources });
    else writeSharedInstanceBufferRanges({ bytes, device, lease: resources.instance, ranges: item.data.uploadRanges });
    return resources;
  }

  #replaceLayerResources(options: {
    allocation: InstanceAllocation;
    bytes: Uint8Array;
    device: GeometryDevice;
    item: SceneRenderItem;
    resources: LayerResources | undefined;
  }): LayerResources {
    const uniformLength = options.item.type === 'line' ? this.#lineUniformScratch.length : this.#uniformScratch.length;
    const { instance, partitions } = acquirePartitionedStorage(options.device, options.bytes, {
      ...options.allocation,
      onValidationError: error => this.#reportFailure(error),
      uniformLength
    });
    const replacement = {
      allocationKey: options.allocation.key,
      partitions,
      compactOpaqueBindGroups: new WeakMap<gpu.SceneGPURenderPipeline, bindings.LayerBindGroups>(),
      compactTransparentBindGroups: new WeakMap<gpu.SceneGPURenderPipeline, bindings.LayerBindGroups>(),
      compactionReady: false,
      frustumRelation: 'intersecting' as const,
      instance,
      linePartitions: options.allocation.linePartitions,
      lineUploadedByteLength: getInitializedLineBytes(options.item, instance)
    };
    if (options.resources) destroyLayerResources(options.resources);
    this.#layers.set(options.item.layer, replacement);
    return replacement;
  }

  #drawItem(pass: gpu.SceneGPUIndexedDrawPass, item: SceneRenderItem, transparent: boolean): void {
    if (isLabelRenderItem(item)) {
      if (transparent) this.#labelTask.value?.draw(pass, item);
      return;
    }
    if (isMeshRenderItem(item)) {
      this.#meshTask.value?.draw(pass, item, transparent);
      return;
    }
    this.#drawStorage(pass, item, transparent);
  }

  #drawStorage(pass: gpu.SceneGPUIndexedDrawPass, item: StorageRenderItem, transparent: boolean): void {
    const device = this.#device;
    const resources = this.#layers.get(item.layer);
    if (!device || !resources || isOutsideMarker(item, resources)) return;
    const useCompaction = isMarkerRenderItem(item) && typeof pass.drawIndexedIndirect === 'function';
    for (let index = 0; index < resources.partitions.length; index += 1) {
      const partition = readInBounds(resources.partitions, index);
      if (!partitionHasActiveRecords(item, partition)) continue;
      const compacted = useCompaction ? getCompactedDraw(resources, transparent) : undefined;
      const pipeline = this.#pipelineForDraw(item, transparent, compacted !== undefined);
      if (!pipeline) continue;
      const instance: InstanceDraw = compacted ?? partition;
      const groups = getStorageBindGroups(device, pipeline, instance);
      this.#bindLayer(pass, { groups, pipeline });
      this.#drawPartition(pass, item, resources, index, instance.indirect);
    }
  }

  #bindLayer(
    pass: gpu.SceneGPUIndexedDrawPass,
    draw: { groups: bindings.LayerBindGroups; pipeline: gpu.SceneGPURenderPipeline }
  ): void {
    pass.setPipeline(draw.pipeline);
    pass.setBindGroup(0, draw.groups[0]);
    pass.setBindGroup(1, draw.groups[1]);
    if (draw.groups[2]) pass.setBindGroup(2, draw.groups[2]);
  }

  #prepareMarkerCompaction(resources: LayerResources, item: MarkerRenderItem): void {
    if (!markerCompactionIsEligible(resources.instance.partitions.length, item.data.count, item.data.outlineVisible)) {
      this.#clearMarkerCompaction(resources);
      return;
    }
    if (resources.frustumRelation !== 'intersecting') return;
    const device = this.#device;
    if (!device) return;
    if (this.#markerCompactionDisabled) return;
    this.#initializeMarkerCompactor(device);
    if (!this.#markerCompactor || resources.compaction) return;
    try {
      resources.compaction = this.#markerCompactor.createResources(
        resources.instance.buffer,
        readInBounds(resources.partitions, 0).uniform,
        resources.instance.byteLength
      );
    } catch {
      this.#markerCompactionDisabled = true;
    }
  }

  #initializeMarkerCompactor(device: GeometryDevice): void {
    if (this.#markerCompactor || !supportsSceneGPUCompute(device)) return;
    try {
      this.#markerCompactor = new MarkerCompactor(device);
    } catch {
      this.#markerCompactionDisabled = true;
    }
  }

  #clearMarkerCompaction(resources: LayerResources): void {
    if (!resources.compaction) return;
    destroyMarkerCompactionResources(resources.compaction);
    resources.compaction = undefined;
    resources.compactOpaqueBindGroups = new WeakMap();
    resources.compactTransparentBindGroups = new WeakMap();
  }

  #drawVisibleOutlines(
    pass: gpu.SceneGPUIndexedDrawPass,
    items: readonly SceneRenderItem[],
    transparent: boolean
  ): void {
    const pipeline = this.#markerTask.value?.pipelines[transparent ? 'outlineTransparent' : 'outlineOpaque'];
    if (!pipeline) return;
    for (const item of items) {
      if (isCubeMarkerRenderItem(item) && markerOutlinePassIsVisible(item, transparent)) {
        this.#drawMarkerOutline(pass, item, pipeline);
      }
    }
  }

  // eslint-disable-next-line max-params -- @hotpath Both passes bind the same outline partitions; picking also writes their ID bases.
  #drawMarkerOutline(
    pass: gpu.SceneGPUIndexedDrawPass,
    item: MarkerRenderItem,
    pipeline: gpu.SceneGPURenderPipeline,
    pickId?: number
  ): void {
    const device = this.#device;
    const resources = this.#layers.get(item.layer);
    const outline = this.#geometries.get(item.data.kind)?.outline;
    if (!device || !resources || !outline || resources.frustumRelation === 'outside') return;
    pass.setVertexBuffer(0, outline.vertex);
    pass.setIndexBuffer(outline.index, 'uint32');
    resources.partitions.forEach(partition => {
      if (!partitionHasActiveRecords(item, partition)) return;
      if (pickId !== undefined) {
        this.#writePickId(partition.uniform, PICK_UNIFORM_OFFSETS.marker, pickId + partition.firstRecord);
      }
      this.#bindLayer(pass, { groups: getStorageBindGroups(device, pipeline, partition), pipeline });
      pass.drawIndexed(outline.indexCount, getActivePartitionRecordCount(item.data.count, partition));
    });
  }

  // eslint-disable-next-line max-params -- @hotpath Issue the color or pick draw without allocating per-partition state.
  #drawPartition(
    pass: gpu.SceneGPUIndexedDrawPass,
    item: StorageRenderItem,
    resources: LayerResources,
    index: number,
    indirect?: { readonly buffer: gpu.SceneGPUBuffer; readonly offset: number }
  ): void {
    const partition = readInBounds(resources.partitions, index);
    if (isMarkerRenderItem(item)) {
      const geometry = this.#geometries.get(item.data.kind);
      if (!geometry) return;
      pass.setVertexBuffer(0, geometry.vertex);
      pass.setIndexBuffer(geometry.index, 'uint32');
      if (indirect && pass.drawIndexedIndirect) pass.drawIndexedIndirect(indirect.buffer, indirect.offset);
      else pass.drawIndexed(geometry.indexCount, getActivePartitionRecordCount(item.data.count, partition));
      return;
    }
    if (isCheckerboardRenderItem(item)) pass.draw(6);
    else if (item.type === 'point')
      drawPoints(pass, resources, { index, count: getActivePartitionRecordCount(item.data.count, partition) });
    else if (item.type === 'triangle') pass.draw(partition.recordCount);
    else {
      const line = resources.linePartitions?.[index];
      if (line) pass.draw(line.segmentCount * 6 + line.joinCount * POLYLINE_JOIN_VERTEX_COUNT);
    }
  }

  #pipelineSetFor(item: StreamRenderItem): PipelinePair | undefined {
    const pipelines = this.#streamTask.value;
    if (!pipelines) return undefined;
    if (item.type === 'point') return pipelines[pointPipeline(item)];
    if (isCheckerboardRenderItem(item)) return pipelines.checkerboard;
    return item.type === 'line' && item.data.depthBias ? pipelines.biasedLine : pipelines[item.type];
  }

  #pipelineForDraw(
    item: StorageRenderItem,
    transparent: boolean,
    compact: boolean
  ): gpu.SceneGPURenderPipeline | undefined {
    const pass = transparent ? 'transparent' : 'opaque';
    if (isMarkerRenderItem(item)) {
      const pipelines = this.#markerTask.value?.pipelines;
      const faces = item.data.shading === 'unlit' ? pipelines?.unlit : pipelines;
      return faces?.[compact ? (transparent ? 'compactTransparent' : 'compactOpaque') : pass];
    }
    return this.#pipelineSetFor(item)?.[pass];
  }

  #loadItemPipelines(items: readonly SceneRenderItem[]): void {
    this.#loadLabelRenderer(items);
    this.#loadMarkerPipelines(items);
    this.#loadStreamPipelines(items);
    this.#loadMeshPipelines(items);
  }

  #loadStreamPipelines(items: readonly SceneRenderItem[]): void {
    if (!this.#streamTask.needsLoad || !items.some(isStreamRenderItem)) return;
    this.#loadResource(this.#streamTask, async ({ device, format }) => {
      const { createStreamPipelines } = await import('./stream-pipelines.js');
      return createDeferredResource(() => createStreamPipelines(device, format));
    });
  }

  #loadMarkerPipelines(items: readonly SceneRenderItem[]): void {
    if (!this.#markerTask.needsLoad || !items.some(isMarkerRenderItem)) return;
    this.#loadResource(this.#markerTask, async ({ device, format }) => {
      const { createMarkerGeometry, createMarkerPipelines } = await import('../layers/markers/pipelines.js');
      return createDeferredResource(() => ({ createMarkerGeometry, pipelines: createMarkerPipelines(device, format) }));
    });
  }

  #loadMeshPipelines(items: readonly SceneRenderItem[]): void {
    if (!this.#meshTask.needsLoad || !items.some(isMeshRenderItem)) return;
    const device = this.#meshDevice();
    if (!device || !this.#format) {
      this.#reportFailure(new DOMException('Scene mesh rendering is unavailable.', 'NotSupportedError'));
      return;
    }
    this.#loadResource(this.#meshTask, async ({ format, onFailure }) => {
      const { MeshRenderer } = await import('../layers/mesh/renderer.js');
      return createDeferredResource(
        () => new MeshRenderer(device, format, { onFailure, requestRender: () => this.#requestRender() }),
        renderer => renderer.disconnect()
      );
    });
  }

  #loadLabelRenderer(items: readonly SceneRenderItem[]): void {
    if (!this.#labelTask.needsLoad || !items.some(isLabelRenderItem)) return;
    this.#loadResource(this.#labelTask, async ({ device, onFailure }) => {
      const { LabelRenderer, supportsLabelRenderer } = await import('../layers/labels/renderer.js');
      if (!supportsLabelRenderer(device)) {
        throw new DOMException('Scene label rendering is unavailable.', 'NotSupportedError');
      }
      return createDeferredResource(
        () => new LabelRenderer(device, () => this.#requestRender(), onFailure),
        renderer => renderer.disconnect()
      );
    });
  }

  #loadResource<Value>(
    task: DeferredResourceTask<Value>,
    load: (context: {
      readonly device: GeometryDevice;
      readonly format: string;
      readonly onFailure: (error: unknown) => void;
    }) => Promise<DeferredResource<Value>>
  ): void {
    const device = this.#device;
    const format = this.#format;
    if (!device || !format) return;
    const generation = this.#generation;
    const isCurrent = () => this.#isCurrentGeneration(generation, device, format);
    const onFailure = (error: unknown) => {
      if (isCurrent()) this.#reportFailure(error);
    };
    void task.start({
      isCurrent,
      load: () => load({ device, format, onFailure }),
      onFailure: error => this.#reportFailure(error),
      onReady: () => this.#requestRender()
    });
  }

  #meshDevice(): MeshRendererDevice | undefined {
    const device = this.#device;
    return device && supportsMeshRendererDevice(device) ? device : undefined;
  }

  // eslint-disable-next-line complexity -- Picking mirrors each render-item draw path.
  #drawPickItem(options: {
    readonly item: SceneRenderItem;
    readonly pass: gpu.SceneGPUIndexedDrawPass;
    readonly pickId: number;
    readonly pipelines: PickPipelines;
    readonly transparent: boolean;
  }): void {
    const { item, pass, pickId, pipelines, transparent } = options;
    if (isLabelRenderItem(item)) {
      this.#labelTask.value?.drawPick(pass, item, pickId);
      return;
    }
    if (isMeshRenderItem(item)) {
      this.#meshTask.value?.drawPick({ item, pass, pickId, pipelines: pipelines.mesh, transparent });
      return;
    }
    const resources = this.#layers.get(item.layer);
    const device = this.#device;
    if (!resources || !device || isOutsideMarker(item, resources)) return;
    const pipeline =
      pipelines[item.type === 'point' ? pointPipeline(item) : item.type][transparent ? 'transparent' : 'opaque'];
    const offset = getPickUniformOffset(item);
    resources.partitions.forEach((partition, index) => {
      if (!partitionHasActiveRecords(item, partition)) return;
      this.#writePickId(partition.uniform, offset, getPartitionPickId(item, partition.firstRecord, pickId));
      this.#bindLayer(pass, { groups: getStorageBindGroups(device, pipeline, partition), pipeline });
      this.#drawPartition(pass, item, resources, index);
    });
    if (isMarkerRenderItem(item) && item.data.outlineVisible) {
      this.#drawMarkerOutline(pass, item, pipelines.outline.opaque, pickId);
    }
  }

  #writePickId(buffer: gpu.SceneGPUBuffer, offset: number, pickId: number): void {
    const device = this.#device;
    if (!device) return;
    this.#pickIdScratch[0] = pickId;
    device.queue.writeBuffer(buffer, offset, this.#pickIdScratch);
  }

  #resetDeferredPipelines(): void {
    this.#generation += 1;
    this.#markerTask.reset();
    this.#markerCompactor = undefined;
    this.#markerCompactionDisabled = false;
    this.#labelTask.reset();
    this.#streamTask.reset();
    this.#meshTask.reset();
  }

  #destroyResources(): void {
    this.#geometries.forEach(resources => {
      resources.vertex.destroy();
      resources.index.destroy();
      resources.outline?.vertex.destroy();
      resources.outline?.index.destroy();
    });
    this.#geometries.clear();
    this.#layers.forEach(destroyLayerResources);
    this.#layers.clear();
  }

  #reportFailure(error: unknown): void {
    if (this.#failure !== undefined) return;
    this.#failure = error;
    this.#onFailure(error);
  }

  #isCurrentGeneration(generation: number, device: GeometryDevice, format: string): boolean {
    return this.#generation === generation && this.#device === device && this.#format === format;
  }
}

function getCompactedDraw(resources: LayerResources, transparent: boolean): InstanceDraw | undefined {
  const compact = resources.compactionReady ? resources.compaction : undefined;
  if (!compact || resources.partitions.length !== 1) return undefined;
  return {
    buffer: resources.instance.buffer,
    bindGroups: transparent ? resources.compactTransparentBindGroups : resources.compactOpaqueBindGroups,
    uniform: readInBounds(resources.partitions, 0).uniform,
    indexBuffer: transparent ? compact.transparent : compact.opaque,
    indirect: { buffer: compact.arguments, offset: transparent ? 20 : 0 }
  };
}

function isOutsideMarker(item: SceneRenderItem, resources: LayerResources): boolean {
  return isMarkerRenderItem(item) && resources.frustumRelation === 'outside';
}

function supportsMeshRendererDevice(device: GeometryDevice): device is MeshRendererDevice {
  return (
    typeof device.createSampler === 'function' &&
    typeof device.queue.copyExternalImageToTexture === 'function' &&
    typeof device.queue.writeTexture === 'function'
  );
}

function destroyLayerResources(resources: LayerResources): void {
  resources.pointSizes?.buffers.forEach(buffer => buffer.destroy());
  destroyMarkerCompactionResources(resources.compaction);
  destroyPartitionUniformResources(resources);
}

function createMarkerGeometryResources(device: GeometryDevice, geometry: MarkerGeometry): GeometryResources {
  const buffers: gpu.SceneGPUBuffer[] = [];
  const createTracked = (data: Float32Array | Uint32Array, usage: number): gpu.SceneGPUBuffer => {
    const buffer = createUploadedBuffer(device, data, usage);
    buffers.push(buffer);
    return buffer;
  };
  try {
    const create = (indices: Uint32Array, vertices: Float32Array): IndexedGeometryResources => ({
      index: createTracked(indices, BUFFER_INDEX),
      indexCount: indices.length,
      vertex: createTracked(vertices, BUFFER_VERTEX)
    });
    const { outlineIndices, outlineVertices } = geometry;
    const outline = outlineIndices?.length && outlineVertices ? create(outlineIndices, outlineVertices) : undefined;
    return { ...create(geometry.indices, geometry.vertices), outline };
  } catch (error) {
    buffers.forEach(buffer => buffer.destroy());
    throw error;
  }
}

function createDefaultViewProjection(aspect: number): Float64Array {
  const inverseSqrt2 = Math.SQRT1_2;
  const view = new Float64Array([
    1,
    0,
    0,
    0,
    0,
    inverseSqrt2,
    -inverseSqrt2,
    0,
    0,
    inverseSqrt2,
    inverseSqrt2,
    0,
    0,
    0,
    -12,
    1
  ]);
  return multiplyPreciseMat4(createPerspectiveMatrix(Math.PI / 4, aspect, 0.01, 10_000), view);
}
