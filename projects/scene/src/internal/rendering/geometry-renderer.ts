// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import type * as gpu from '../gpu/platform.js';
import {
  BUFFER_USAGE,
  supportsSceneGeometryRendering,
  supportsSceneTextureUpload,
  supportsSceneGPUCompute,
  supportsSceneGPUIndexedDrawPass
} from '../gpu/platform.js';
import { writeSharedInstanceBufferRanges } from '../gpu/shared-instance-buffer.js';
import { createUploadedBuffer, withResourceRollback } from '../gpu/uploaded-buffer.js';
import { MarkerBoundsClassifier } from '../layers/markers/bounds.js';
import {
  destroyMarkerCompactionResources,
  MarkerCompactor,
  markerCompactionIsEligible,
  writeMarkerCompactionUniforms,
  type MarkerCompactionResources
} from '../layers/markers/compaction.js';
import type { MarkerGeometry } from '../layers/markers/pipelines.js';
import type { MeshRendererDevice } from '../layers/mesh/renderer.js';
import type { FrustumRelation } from '../math/frustum.js';
import { identityPreciseMat4, multiplyMat4Into, multiplyPreciseMat4, writeMat4ToFloat32 } from '../math/mat4.js';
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
  type ConnectedLineDrawPartition
} from './instance-partitions.js';
import { writeFrameNormalTransform } from './lighting.js';
import { canRetainEmptyLine, getInitializedLineBytes, writeLineInstance } from './line-resources.js';
import type * as bindings from './partition-resources.js';
import {
  acquirePartitionedStorage,
  bindStorageGroups,
  DEFAULT_LAYER_UNIFORM_LENGTH,
  destroyPartitionUniformResources,
  getStorageBindGroups,
  writeChangedPartitionUniforms
} from './partition-resources.js';
import type { PickPipelines } from './picking/pipelines.js';
import {
  forEachPickRange,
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
import {
  drawStreamPartition,
  updatePointSizes,
  writeStreamUniforms,
  type PointSizeResources
} from './stream-resources.js';

export type GeometryDevice = gpu.SceneGeometryDevice;

type StorageRenderItem = MarkerRenderItem | StreamRenderItem;

interface PickDraw {
  readonly pickId: number;
  readonly pipelines: PickPipelines;
}

interface OutlineDraw {
  readonly outlinePipeline: gpu.SceneGPURenderPipeline;
  readonly pickId?: number;
}
type DrawMode = keyof PipelinePair | PickDraw | OutlineDraw;

interface InstanceDraw extends bindings.StorageBindings {
  readonly indirect?: { readonly buffer: gpu.SceneGPUBuffer; readonly offset: number };
}

interface StorageDraw {
  readonly compacted?: InstanceDraw;
  readonly geometry?: IndexedGeometryResources;
  readonly pick?: { readonly id: number; readonly offset: number };
  readonly pipeline: gpu.SceneGPURenderPipeline;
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
  compaction?: {
    readonly resources: MarkerCompactionResources;
    readonly passes: Record<keyof PipelinePair, InstanceDraw>;
    ready: boolean;
  };
  frustumRelation: FrustumRelation;
  linePartitions?: readonly ConnectedLineDrawPartition[];
  lineUploadedByteLength?: number;
}

interface GeometryContext {
  readonly canvas: HTMLCanvasElement;
  readonly device: GeometryDevice;
  readonly format: string;
}

interface GeometryFrame extends GeometryContext {
  readonly projection: Matrix4;
  readonly pixelRatio: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export class GeometryRenderer {
  #context?: GeometryContext;
  #cssViewport?: { readonly height: number; readonly width: number };
  readonly #geometries = new Map<PrimitiveKind, GeometryResources>();
  readonly #layers = new Map<HTMLElement, LayerResources>();
  #markerCompactor?: MarkerCompactor;
  #markerCompactionDisabled = false;
  readonly #markerBoundsClassifier = new MarkerBoundsClassifier();
  #pickIdScratch = new Uint32Array(1);
  readonly #labelTask = this.#createGeometryTask(
    item => item.type === 'label',
    async ({ device, onFailure }) => {
      const { LabelRenderer, supportsLabelRenderer } = await import('../layers/labels/renderer.js');
      if (!supportsLabelRenderer(device))
        throw new DOMException('Scene label rendering is unavailable.', 'NotSupportedError');
      return createDeferredResource(
        () => new LabelRenderer(device, () => this.#requestRender(), onFailure),
        renderer => renderer.disconnect()
      );
    }
  );
  readonly #markerTask = this.#createGeometryTask(
    item => item.type === 'marker',
    async ({ device, format }) => {
      const { createMarkerGeometry, createMarkerPipelines } = await import('../layers/markers/pipelines.js');
      return createDeferredResource(() => ({ createMarkerGeometry, pipelines: createMarkerPipelines(device, format) }));
    }
  );
  readonly #streamTask = this.#createGeometryTask(isStreamRenderItem, async ({ device, format }) => {
    const { createStreamPipelines } = await import('./stream-pipelines.js');
    return createDeferredResource(() => createStreamPipelines(device, format));
  });
  readonly #meshTask = this.#createGeometryTask(
    item => item.type === 'mesh',
    ({ device, format, onFailure }) => {
      if (!supportsMeshRendererDevice(device))
        throw new DOMException('Scene mesh rendering is unavailable.', 'NotSupportedError');
      return import('../layers/mesh/renderer.js').then(({ MeshRenderer }) =>
        createDeferredResource(
          () => new MeshRenderer(device, format, { onFailure, requestRender: () => this.#requestRender() }),
          renderer => renderer.disconnect()
        )
      );
    }
  );
  readonly #tasks = [this.#labelTask, this.#markerTask, this.#streamTask, this.#meshTask];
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
    return this.#context !== undefined;
  }

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGPUDevice, format: string): void {
    this.disconnect();
    if (!supportsSceneGeometryRendering(device)) return;
    this.#context = { canvas, device, format };
  }

  disconnect(): void {
    this.#context = undefined;
    this.#markerCompactor = undefined;
    this.#markerCompactionDisabled = false;
    for (const task of this.#tasks) task.reset();
    this.#destroyResources();
    this.#cssViewport = undefined;
    this.#failure = undefined;
  }

  prepare(items: readonly SceneRenderItem[], viewProjection?: Matrix4): Matrix4 | undefined {
    const context = this.#context;
    if (!context) return undefined;
    const { canvas } = context;
    this.#pruneLayerResources(items);
    const projection = viewProjection ?? createDefaultViewProjection(canvas.width / canvas.height);
    const viewport = items.some(item => item.type !== 'marker' && item.type !== 'mesh')
      ? canvas.getBoundingClientRect()
      : undefined;
    this.#cssViewport = viewport;
    const pixelRatio = viewport && viewport.width > 0 ? canvas.width / viewport.width : 1;
    const frame: GeometryFrame = {
      ...context,
      projection,
      pixelRatio,
      viewportHeight: canvas.height,
      viewportWidth: canvas.width
    };
    for (const item of items) this.#prepareItem(frame, item);
    this.#loadItemPipelines(items);
    return projection;
  }

  readyFor(items: readonly SceneRenderItem[], currentItems: readonly SceneRenderItem[] = items): boolean {
    this.#loadItemPipelines(items);
    if (this.#failure !== undefined) return false;
    const currentByLayer = new Map(currentItems.map(item => [item.layer, item]));
    return items.every(item => !itemRequiresGeometry(item) || this.#itemIsReady(item, currentByLayer.get(item.layer)));
  }

  #itemIsReady(item: SceneRenderItem, current: SceneRenderItem | undefined): boolean {
    if (item.type === 'label') {
      const renderer = this.#labelTask.value;
      return renderer !== undefined && (!current || (current.type === 'label' && renderer.readyFor(current)));
    }
    if (item.type === 'mesh') {
      const renderer = this.#meshTask.value;
      return renderer !== undefined && (!current || (current.type === 'mesh' && renderer.readyFor(current)));
    }
    return (item.type === 'marker' ? this.#markerTask.value : this.#streamTask.value) !== undefined;
  }

  getPreparedCssViewport(): { readonly height: number; readonly width: number } | undefined {
    return this.#cssViewport;
  }

  encodeCompaction(encoder: gpu.SceneGPUCommandEncoder, items: readonly SceneRenderItem[]): void {
    const compactor = this.#markerCompactor;
    if (compactor) {
      for (const item of items) {
        if (item.type !== 'marker' || item.opacity === 0) continue;
        const resources = this.#layers.get(item.layer);
        const geometry = this.#geometries.get(item.data.kind);
        if (!resources?.compaction || resources.frustumRelation !== 'intersecting' || !geometry) continue;
        resources.compaction.ready = compactor.encode({
          count: item.data.count,
          encoder,
          indexCount: geometry.indexCount,
          resources: resources.compaction.resources
        });
      }
    }
    this.#meshTask.value?.encodeCompute(encoder);
  }

  drawItems(pass: gpu.SceneGPURenderPass, items: readonly SceneRenderItem[], transparent: boolean): void {
    if (!this.#context?.device || !supportsSceneGPUIndexedDrawPass(pass)) return;
    const mode = transparent ? 'transparent' : 'opaque';
    for (const item of items) {
      if (transparent ? isTransparentItem(item) : isOpaqueItem(item)) this.#drawItem(pass, item, mode);
    }
    this.#drawVisibleOutlines(pass, items, transparent);
  }

  drawPickItems(pass: gpu.SceneGPURenderPass, items: readonly SceneRenderItem[], pipelines: PickPipelines): void {
    if (!supportsSceneGPUIndexedDrawPass(pass) || !this.#context?.device) return;
    forEachPickRange(items, (item, pickId) => this.#drawItem(pass, item, { pickId, pipelines }));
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

  #prepareItem(frame: GeometryFrame, item: SceneRenderItem): void {
    if (item.type === 'label') return this.#labelTask.value?.prepare(item, frame.projection, frame);
    if (item.type === 'mesh') return this.#meshTask.value?.prepare(item, frame.projection);
    this.#prepareStorage(frame, item);
  }

  #prepareStorage(frame: GeometryFrame, item: StorageRenderItem): void {
    if (item.data.count === 0) return this.#prepareEmptyLayer(frame.device, item);
    const { bytes, ready } = item.data;
    if (!bytes?.byteLength || !ready) return;
    if (item.type === 'marker') this.#ensureGeometry(frame.device, item.data.kind);
    const resources = this.#ensureLayerResources(frame.device, item);
    if (!resources) return;
    if (item.type === 'point') updatePointSizes(frame.device, resources, item.sizes);
    this.#writeLayerUniforms(resources, item, frame);
    if (item.type === 'marker') this.#prepareMarker(frame, item, resources);
  }

  #prepareEmptyLayer(device: GeometryDevice, item: StorageRenderItem): void {
    // A planar replacement supplies both active planes on refill, even after an empty scan.
    if (item.type === 'point' && item.data.planar && item.data.ready && item.data.countLimit !== 0) return;
    const resources = this.#layers.get(item.layer);
    if (item.type === 'line' && canRetainEmptyLine(item, resources) && this.#ensureLayerResources(device, item)) return;
    if (resources) destroyLayerResources(resources);
    this.#layers.delete(item.layer);
  }

  #prepareMarker(frame: GeometryFrame, item: MarkerRenderItem, resources: LayerResources): void {
    if (resources.compaction) resources.compaction.ready = false;
    resources.frustumRelation = this.#markerBoundsClassifier.classify(
      item.data.bounds,
      frame.projection,
      item.frameMatrix
    );
    this.#prepareMarkerCompaction(frame.device, resources, item);
  }

  #writeLayerUniforms(resources: LayerResources, item: StorageRenderItem, frame: GeometryFrame): void {
    // Write item-wide values once; each partition only overwrites its own fields.
    const uniforms = this.#writeItemUniforms(item, frame);
    for (let index = 0; index < resources.instance.partitions.length; index += 1) {
      const partition = readInBounds(resources.partitions, index);
      if (item.type === 'marker') {
        if (!partitionHasActiveRecords(item, partition)) break;
        uniforms[32] = getActivePartitionRecordCount(item.data.count, partition);
      } else {
        writeInstancePartitionUniforms(uniforms, {
          item,
          line: resources.linePartitions?.[index],
          recordCount: resources.lineUploadedByteLength === undefined ? partition.recordCount : item.data.count
        });
      }
      writeChangedPartitionUniforms(frame.device, partition, uniforms);
    }
  }

  #writeItemUniforms(item: StorageRenderItem, frame: GeometryFrame): Float32Array {
    const uniforms = item.type === 'line' ? this.#lineUniformScratch : this.#uniformScratch;
    uniforms.fill(0);
    writeMat4ToFloat32(uniforms, multiplyMat4Into(frame.projection, item.frameMatrix, this.#matrixScratch));
    if (item.type === 'marker') {
      writeFrameNormalTransform(uniforms, item.frameMatrix);
      writeMarkerCompactionUniforms(uniforms, item.data.kind, item.opacity);
    } else {
      writeStreamUniforms(uniforms, item, frame);
    }
    return uniforms;
  }

  #ensureGeometry(device: GeometryDevice, kind: PrimitiveKind): void {
    const existing = this.#geometries.get(kind);
    if (existing) return;
    const geometry = this.#markerTask.value?.createMarkerGeometry(kind);
    if (geometry) this.#geometries.set(kind, createMarkerGeometryResources(device, geometry));
  }

  #ensureLayerResources(device: GeometryDevice, item: StorageRenderItem): LayerResources | undefined {
    const bytes = item.data.bytes;
    if (!bytes) return undefined;
    const resources = this.#layers.get(item.layer);
    const allocation = getInstanceAllocation(item, device, resources?.instance);
    if (resources?.allocationKey === allocation.key && canReuseInstance(resources.instance, bytes)) {
      if (item.type === 'line') writeLineInstance({ bytes, device, draws: allocation.linePartitions, item, resources });
      else
        writeSharedInstanceBufferRanges({ bytes, device, lease: resources.instance, ranges: item.data.uploadRanges });
      return resources;
    }
    if (item.data.count === 0) return undefined;
    const storage = acquirePartitionedStorage(device, bytes, {
      ...allocation,
      onValidationError: error => this.#reportFailure(error),
      uniformLength: item.type === 'line' ? this.#lineUniformScratch.length : this.#uniformScratch.length
    });
    const replacement: LayerResources = {
      ...storage,
      allocationKey: allocation.key,
      frustumRelation: 'intersecting',
      linePartitions: allocation.linePartitions,
      lineUploadedByteLength: getInitializedLineBytes(item, storage.instance)
    };
    if (resources) destroyLayerResources(resources);
    this.#layers.set(item.layer, replacement);
    return replacement;
  }

  #drawItem(pass: gpu.SceneGPUIndexedDrawPass, item: SceneRenderItem, mode: keyof PipelinePair | PickDraw): void {
    if (item.type === 'label') {
      if (mode !== 'opaque') this.#labelTask.value?.draw(pass, item, mode === 'transparent' ? undefined : mode.pickId);
      return;
    }
    if (item.type === 'mesh') {
      const draw = typeof mode === 'string' ? mode : { pickId: mode.pickId, pipeline: mode.pipelines.mesh };
      this.#meshTask.value?.draw(pass, item, draw);
      return;
    }
    this.#drawStorage(pass, item, mode);
  }

  #drawStorage(pass: gpu.SceneGPUIndexedDrawPass, item: StorageRenderItem, mode: DrawMode): void {
    const device = this.#context?.device;
    const resources = this.#layers.get(item.layer);
    if (!device || !resources || isOutsideMarker(item, resources)) return;
    const draw = this.#getStorageDraw(pass, { item, resources, mode });
    if (draw) this.#encodeStorageDraw(pass, { device, item, resources, draw });
    if (typeof mode !== 'string' && 'pipelines' in mode && item.type === 'marker' && item.data.outlineVisible) {
      this.#drawStorage(pass, item, { outlinePipeline: mode.pipelines.outline, pickId: mode.pickId });
    }
  }

  #encodeStorageDraw(
    pass: gpu.SceneGPUIndexedDrawPass,
    {
      device,
      item,
      resources,
      draw
    }: { device: GeometryDevice; item: StorageRenderItem; resources: LayerResources; draw: StorageDraw }
  ): void {
    const { compacted, geometry, pick, pipeline } = draw;
    const stream = item.type === 'marker' ? undefined : { item, resources };
    pass.setPipeline(pipeline);
    if (geometry) {
      pass.setVertexBuffer(0, geometry.vertex);
      pass.setIndexBuffer(geometry.index, 'uint32');
    }
    for (let index = 0; index < resources.partitions.length; index += 1) {
      const partition = readInBounds(resources.partitions, index);
      if (!partitionHasActiveRecords(item, partition)) continue;
      if (pick)
        this.#writePickId(partition.uniform, pick.offset, getPartitionPickId(item, partition.firstRecord, pick.id));
      bindStorageGroups(pass, getStorageBindGroups(device, pipeline, compacted ?? partition));
      if (stream) drawStreamPartition(pass, stream, index);
      else drawIndexedPartition(pass, draw, getActivePartitionRecordCount(item.data.count, partition));
    }
  }

  #getStorageDraw(
    pass: gpu.SceneGPUIndexedDrawPass,
    { item, resources, mode }: { item: StorageRenderItem; resources: LayerResources; mode: DrawMode }
  ): StorageDraw | undefined {
    const geometry = item.type === 'marker' ? this.#geometries.get(item.data.kind) : undefined;
    if (typeof mode !== 'string') return getPickOrOutlineDraw(mode, item, geometry);
    if (!partitionHasActiveRecords(item, readInBounds(resources.partitions, 0))) return undefined;
    const compacted =
      item.type === 'marker' && typeof pass.drawIndexedIndirect === 'function'
        ? resources.compaction?.ready
          ? resources.compaction.passes[mode]
          : undefined
        : undefined;
    const pipeline = this.#pipelineForDraw(item, mode, compacted !== undefined);
    return pipeline ? { compacted, geometry, pipeline } : undefined;
  }

  #prepareMarkerCompaction(device: GeometryDevice, resources: LayerResources, item: MarkerRenderItem): void {
    if (!markerCompactionIsEligible(resources.instance.partitions.length, item.data.count, item.data.outlineVisible)) {
      if (resources.compaction) {
        destroyMarkerCompactionResources(resources.compaction.resources);
        resources.compaction = undefined;
      }
      return;
    }
    if (resources.frustumRelation !== 'intersecting' || this.#markerCompactionDisabled || resources.compaction) return;
    try {
      const compactor = (this.#markerCompactor ??= supportsSceneGPUCompute(device)
        ? new MarkerCompactor(device)
        : undefined);
      if (compactor) resources.compaction = createCompactedDraws(compactor, resources);
    } catch {
      this.#markerCompactionDisabled = true;
    }
  }

  #drawVisibleOutlines(
    pass: gpu.SceneGPUIndexedDrawPass,
    items: readonly SceneRenderItem[],
    transparent: boolean
  ): void {
    const pipeline = this.#markerTask.value?.pipelines.outline[transparent ? 'transparent' : 'opaque'];
    if (!pipeline) return;
    const mode = { outlinePipeline: pipeline };
    for (const item of items) {
      if (markerOutlinePassIsVisible(item, transparent)) this.#drawStorage(pass, item, mode);
    }
  }

  #pipelineSetFor(item: StreamRenderItem): PipelinePair | undefined {
    const pipelines = this.#streamTask.value;
    if (!pipelines) return undefined;
    if (item.type === 'point') return pipelines.point(pointPipeline(item));
    if (item.type === 'line' && item.checkerboard !== undefined) return pipelines.checkerboard;
    return item.type === 'line' && item.data.depthBias ? pipelines.biasedLine : pipelines[item.type];
  }

  #pipelineForDraw(
    item: StorageRenderItem,
    pass: keyof PipelinePair,
    compact: boolean
  ): gpu.SceneGPURenderPipeline | undefined {
    if (item.type === 'marker') {
      const pipelines = this.#markerTask.value?.pipelines;
      const faces = item.data.shading === 'unlit' ? pipelines?.unlit : pipelines;
      return (compact ? faces?.compact : faces)?.[pass];
    }
    return this.#pipelineSetFor(item)?.[pass];
  }

  #loadItemPipelines(items: readonly SceneRenderItem[]): void {
    const context = this.#context;
    if (!context) {
      if (items.some(item => item.type === 'mesh')) {
        this.#reportFailure(new DOMException('Scene mesh rendering is unavailable.', 'NotSupportedError'));
      }
      return;
    }
    for (const task of this.#tasks) task.loadIfNeeded(context, items);
  }

  #createGeometryTask<Value>(
    matches: (item: SceneRenderItem) => boolean,
    load: (
      context: GeometryContext & { readonly onFailure: (error: unknown) => void }
    ) => Promise<DeferredResource<Value>>
  ) {
    const task = new DeferredResourceTask<Value>();
    return {
      get value() {
        return task.value;
      },
      reset: () => task.reset(),
      loadIfNeeded: (context: GeometryContext, items: readonly SceneRenderItem[]) => {
        if (!task.needsLoad || !items.some(matches)) return;
        const isCurrent = () => context === this.#context;
        const onFailure = (error: unknown) => {
          if (isCurrent()) this.#reportFailure(error);
        };
        void task.start({
          isCurrent,
          load: () => load({ ...context, onFailure }),
          onFailure,
          onReady: () => this.#requestRender()
        });
      }
    };
  }

  #writePickId(buffer: gpu.SceneGPUBuffer, offset: number, pickId: number): void {
    this.#pickIdScratch[0] = pickId;
    this.#context?.device.queue.writeBuffer(buffer, offset, this.#pickIdScratch);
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
}

function canReuseInstance(instance: bindings.PartitionedStorage['instance'], bytes: Uint8Array): boolean {
  return instance.bytes === bytes || instance.tryReassign(bytes);
}

function createCompactedDraws(
  compactor: MarkerCompactor,
  layer: LayerResources
): NonNullable<LayerResources['compaction']> {
  const { buffer, byteLength } = layer.instance;
  const { uniform } = readInBounds(layer.partitions, 0);
  const resources = compactor.createResources(buffer, uniform, byteLength);
  const draw = (indexBuffer: gpu.SceneGPUBuffer, offset: number): InstanceDraw => ({
    buffer,
    uniform,
    indexBuffer,
    indirect: { buffer: resources.arguments, offset },
    bindGroups: new WeakMap()
  });
  return {
    resources,
    passes: { opaque: draw(resources.opaque, 0), transparent: draw(resources.transparent, 20) },
    ready: false
  };
}

function getPickOrOutlineDraw(
  mode: PickDraw | OutlineDraw,
  item: StorageRenderItem,
  geometry: GeometryResources | undefined
): StorageDraw | undefined {
  const pick = mode.pickId === undefined ? undefined : { id: mode.pickId, offset: getPickUniformOffset(item) };
  if ('outlinePipeline' in mode) {
    return geometry?.outline ? { geometry: geometry.outline, pick, pipeline: mode.outlinePipeline } : undefined;
  }
  return {
    geometry,
    pick,
    pipeline: item.type === 'point' ? mode.pipelines.point(pointPipeline(item)) : mode.pipelines[item.type]
  };
}

function drawIndexedPartition(pass: gpu.SceneGPUIndexedDrawPass, draw: StorageDraw, count: number): void {
  const { geometry, compacted } = draw;
  if (!geometry) return;
  const indirect = compacted?.indirect;
  if (indirect && pass.drawIndexedIndirect) pass.drawIndexedIndirect(indirect.buffer, indirect.offset);
  else pass.drawIndexed(geometry.indexCount, count);
}

function isOutsideMarker(item: SceneRenderItem, resources: LayerResources): boolean {
  return item.type === 'marker' && resources.frustumRelation === 'outside';
}

function supportsMeshRendererDevice(device: GeometryDevice): device is MeshRendererDevice {
  return supportsSceneTextureUpload(device) && typeof device.queue.copyExternalImageToTexture === 'function';
}

function destroyLayerResources(resources: LayerResources): void {
  resources.pointSizes?.buffers.forEach(buffer => buffer.destroy());
  destroyMarkerCompactionResources(resources.compaction?.resources);
  destroyPartitionUniformResources(resources);
}

function createMarkerGeometryResources(device: GeometryDevice, geometry: MarkerGeometry): GeometryResources {
  return withResourceRollback(track => {
    const create = ({ indices, vertices }: Pick<MarkerGeometry, 'indices' | 'vertices'>): IndexedGeometryResources => ({
      index: track(createUploadedBuffer(device, indices, BUFFER_USAGE.INDEX)),
      indexCount: indices.length,
      vertex: track(createUploadedBuffer(device, vertices, BUFFER_USAGE.VERTEX))
    });
    const outline = geometry.outline ? create(geometry.outline) : undefined;
    return { ...create(geometry), outline };
  });
}

const DEFAULT_VIEW = createDefaultView();
function createDefaultView(): Float64Array {
  const view = identityPreciseMat4();
  view[5] = Math.SQRT1_2;
  view[6] = -Math.SQRT1_2;
  view[9] = Math.SQRT1_2;
  view[10] = Math.SQRT1_2;
  view[14] = -12;
  return view;
}

function createDefaultViewProjection(aspect: number): Float64Array {
  return multiplyPreciseMat4(createPerspectiveMatrix(Math.PI / 4, aspect, 0.01, 10_000), DEFAULT_VIEW);
}
