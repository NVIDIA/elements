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
import { createUploadedBuffer, destroyGPUResources, withResourceRollback } from '../gpu/uploaded-buffer.js';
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
import { DeferredResourceTask } from './deferred-resource.js';
import type { PipelinePair } from './geometry-pipelines.js';
import {
  canRetainEmptyLine,
  getActivePartitionRecordCount,
  getInitializedLineBytes,
  getInstanceAllocation,
  getPartitionPickId,
  getPickUniformOffset,
  partitionHasActiveRecords,
  writeInstancePartitionUniforms,
  writeLineInstance,
  type LineInstanceResources
} from './instance-partitions.js';
import { pruneLayerResources } from './layer-resources.js';
import { writeFrameNormalTransform } from './lighting.js';
import type * as bindings from './partition-resources.js';
import {
  acquirePartitionedStorage,
  bindStorageGroups,
  DEFAULT_LAYER_UNIFORM_LENGTH,
  destroyPartitionUniformResources,
  writeChangedPartitionUniforms
} from './partition-resources.js';
import type { PickPipelines } from './picking/pipelines.js';
import { createPickIdWriter } from './picking/uniform-offsets.js';
import {
  forEachPickRange,
  isOpaqueItem,
  isStreamRenderItem,
  isTransparentItem,
  itemRequiresGeometry,
  markerOutlinePassIsVisible,
  pointPipeline,
  type FrameViewport,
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
  readonly argumentBuffer: gpu.SceneGPUBuffer;
  readonly argumentOffset: number;
}

interface StorageDraw {
  readonly compacted?: InstanceDraw;
  readonly geometry?: IndexedGeometryResources;
  readonly pickId?: number;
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

interface LayerResources extends bindings.PartitionedStorage, PointSizeResources, LineInstanceResources {
  readonly allocationKey: string;
  compaction?: {
    readonly resources: MarkerCompactionResources;
    readonly passes: Record<keyof PipelinePair, InstanceDraw>;
    ready: boolean;
  };
  frustumRelation: FrustumRelation;
}

interface StorageDrawLayer {
  readonly device: GeometryDevice;
  readonly item: StorageRenderItem;
  readonly resources: LayerResources;
}

interface GeometryContext {
  readonly onFailure: (error: unknown) => void;
  readonly canvas: HTMLCanvasElement;
  readonly device: GeometryDevice;
  readonly format: string;
}

interface GeometryFrame extends FrameViewport {
  readonly device: GeometryDevice;
  readonly projection: Matrix4;
}

export class GeometryRenderer {
  #context?: GeometryContext;
  #cssViewport?: { readonly height: number; readonly width: number };
  readonly #geometries = new Map<PrimitiveKind, GeometryResources>();
  readonly #layers = new Map<HTMLElement, LayerResources>();
  #markerCompactor?: MarkerCompactor;
  #markerCompactionDisabled = false;
  readonly #markerBoundsClassifier = new MarkerBoundsClassifier();
  readonly #writePickId = createPickIdWriter();
  readonly #tasks: {
    reset(): void;
    loadIfNeeded(context: GeometryContext, items: readonly SceneRenderItem[]): void;
  }[] = [];
  readonly #labelTask = this.#createGeometryTask(
    item => item.type === 'label',
    async ({ device, onFailure }) => {
      const { LabelRenderer } = await import('../layers/labels/renderer.js');
      if (!supportsSceneTextureUpload(device))
        throw new DOMException('Scene label rendering is unavailable.', 'NotSupportedError');
      return () =>
        new LabelRenderer(device, { requestRender: this.#requestRender, onFailure, sampleCount: this.#sampleCount });
    },
    renderer => renderer.disconnect()
  );
  readonly #markerTask = this.#createGeometryTask(
    item => item.type === 'marker',
    async ({ device, format }) => {
      const { createMarkerGeometry, createMarkerPipelines } = await import('../layers/markers/pipelines.js');
      return () => ({ createMarkerGeometry, pipelines: createMarkerPipelines(device, format, this.#sampleCount) });
    }
  );
  readonly #streamTask = this.#createGeometryTask(isStreamRenderItem, async ({ device, format }) => {
    const { createStreamPipelines } = await import('./stream-pipelines.js');
    return () => createStreamPipelines(device, format, this.#sampleCount);
  });
  readonly #meshTask = this.#createGeometryTask(
    item => item.type === 'mesh',
    async ({ device, format, onFailure }) => {
      if (!supportsMeshRendererDevice(device))
        throw new DOMException('Scene mesh rendering is unavailable.', 'NotSupportedError');
      const { MeshRenderer } = await import('../layers/mesh/renderer.js');
      return () =>
        new MeshRenderer(device, format, {
          onFailure,
          requestRender: this.#requestRender,
          sampleCount: this.#sampleCount
        });
    },
    renderer => renderer.disconnect()
  );
  readonly #lineUniformScratch = new Float32Array(48);
  readonly #uniformScratch = new Float32Array(DEFAULT_LAYER_UNIFORM_LENGTH);
  readonly #matrixScratch = new Float64Array(16);
  #failure?: unknown;
  readonly #onFailure: (error: unknown) => void;
  readonly #requestRender: () => void;
  readonly #sampleCount: gpu.SceneSampleCount;

  constructor(
    requestRender: () => void,
    onFailure: (error: unknown) => void = () => undefined,
    sampleCount: gpu.SceneSampleCount = 1
  ) {
    this.#sampleCount = sampleCount;
    this.#requestRender = requestRender;
    this.#onFailure = onFailure;
  }

  get active(): boolean {
    return this.#context !== undefined;
  }

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGPUDevice, format: string): void {
    this.disconnect();
    if (!supportsSceneGeometryRendering(device)) return;
    const context: GeometryContext = {
      canvas,
      device,
      format,
      onFailure: error => {
        if (context === this.#context) this.#reportFailure(error);
      }
    };
    this.#context = context;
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
    const { canvas, device } = context;
    this.#pruneLayerResources(items);
    const projection = viewProjection ?? createDefaultViewProjection(canvas.width / canvas.height);
    const viewport = items.some(item => item.type !== 'marker' && item.type !== 'mesh')
      ? canvas.getBoundingClientRect()
      : undefined;
    this.#cssViewport = viewport;
    const pixelRatio = viewport && viewport.width > 0 ? canvas.width / viewport.width : 1;
    const frame: GeometryFrame = {
      device,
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
    pruneLayerResources(this.#layers, destroyLayerResources, liveLayers);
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
    if (resources?.allocationKey === allocation.key && resources.instance.tryReassign(bytes)) {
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
    const layer = { device, item, resources };
    const draw = this.#getStorageDraw(pass, layer, mode);
    if (draw) this.#encodeStorageDraw(pass, layer, draw);
    if (typeof mode !== 'string' && 'pipelines' in mode && item.type === 'marker' && item.data.outlineVisible) {
      this.#drawStorage(pass, item, { outlinePipeline: mode.pipelines.outline, pickId: mode.pickId });
    }
  }

  #encodeStorageDraw(
    pass: gpu.SceneGPUIndexedDrawPass,
    { device, item, resources }: StorageDrawLayer,
    draw: StorageDraw
  ): void {
    const { compacted, geometry, pickId, pipeline } = draw;
    const pickOffset = pickId === undefined ? 0 : getPickUniformOffset(item);
    pass.setPipeline(pipeline);
    if (geometry) {
      pass.setVertexBuffer(0, geometry.vertex);
      pass.setIndexBuffer(geometry.index, 'uint32');
    }
    for (let index = 0; index < resources.partitions.length; index += 1) {
      const partition = readInBounds(resources.partitions, index);
      if (!partitionHasActiveRecords(item, partition)) continue;
      if (pickId !== undefined && this.#context)
        this.#writePickId(
          this.#context.device.queue,
          partition.uniform,
          pickOffset,
          getPartitionPickId(item, partition.firstRecord, pickId)
        );
      bindStorageGroups(pass, device, pipeline, compacted ?? partition);
      if (item.type === 'marker')
        drawIndexedPartition(pass, draw, getActivePartitionRecordCount(item.data.count, partition));
      else drawStreamPartition(pass, item, resources, index);
    }
  }

  #getStorageDraw(
    pass: gpu.SceneGPUIndexedDrawPass,
    { item, resources }: StorageDrawLayer,
    mode: DrawMode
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
    load: (context: GeometryContext) => Promise<() => Value>,
    release?: (value: Value) => void
  ) {
    const task = new DeferredResourceTask(release);
    this.#tasks.push({
      reset: () => task.reset(),
      loadIfNeeded: (context: GeometryContext, items: readonly SceneRenderItem[]) => {
        if (!task.needsLoad || !items.some(matches)) return;
        void task.start({
          load: () => load(context),
          create: create => create(),
          onFailure: context.onFailure,
          onReady: this.#requestRender
        });
      }
    });
    return task;
  }

  #destroyResources(): void {
    this.#geometries.forEach(resources => {
      destroyGPUResources(resources.vertex, resources.index, resources.outline?.vertex, resources.outline?.index);
    });
    this.#geometries.clear();
    pruneLayerResources(this.#layers, destroyLayerResources);
  }

  #reportFailure(error: unknown): void {
    if (this.#failure !== undefined) return;
    this.#failure = error;
    this.#onFailure(error);
  }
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
    argumentBuffer: resources.arguments,
    argumentOffset: offset,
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
  const { pickId } = mode;
  if ('outlinePipeline' in mode) {
    return geometry?.outline ? { geometry: geometry.outline, pickId, pipeline: mode.outlinePipeline } : undefined;
  }
  return {
    geometry,
    pickId,
    pipeline: item.type === 'point' ? mode.pipelines.point(pointPipeline(item)) : mode.pipelines[item.type]
  };
}

function drawIndexedPartition(pass: gpu.SceneGPUIndexedDrawPass, draw: StorageDraw, count: number): void {
  const { geometry, compacted } = draw;
  if (!geometry) return;
  if (compacted && pass.drawIndexedIndirect)
    pass.drawIndexedIndirect(compacted.argumentBuffer, compacted.argumentOffset);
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
