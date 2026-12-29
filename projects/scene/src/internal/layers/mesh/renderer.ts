// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../../gpu/platform.js';
import { supportsSceneGPUCompute } from '../../gpu/platform.js';
import type {
  SceneGPUIndexedDrawPass,
  SceneGPUBindGroup,
  SceneGPURenderPipeline,
  SceneGPUSampler,
  SceneGPUTexture
} from '../../gpu/platform.js';
import { multiplyMat4Into, writeMat4ToFloat32 } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getActivePartitionRecordCount, getMarkerInstanceByteLength } from '../../rendering/instance-partitions.js';
import { writeFrameNormalTransform } from '../../rendering/lighting.js';
import type { PickPipelinePair } from '../../rendering/picking/pipelines.js';
import { PICK_UNIFORM_OFFSETS } from '../../rendering/picking/uniform-offsets.js';
import { getPickItemCount, type MeshRenderItem } from '../../rendering/render-items.js';
import { hasVersionedRangeCoverage } from '../../structures/versioned-range-journal.js';
import { compileHeightfield, prepareHeightfield } from '../heightfield/compile.js';
import { refreshHeightfield, uploadHeightfieldRefresh } from '../heightfield/fallback.js';
import {
  HeightfieldGPUCompiler,
  sameHeightfieldSource,
  sameHeightfieldTopology,
  type HeightfieldGPUState
} from '../heightfield/gpu.js';
import { changedRegion, normalRegion } from '../heightfield/publication.js';
import { MESH_FLOAT_ATTRIBUTES } from './geometry.js';
import { MeshGPUCompiler, meshGPUIsEligible, sameMeshGPUTopology, type MeshGPUState } from './gpu.js';
import { createMeshPipelines, type MeshPipelines } from './pipelines.js';
import {
  continueMeshGeometryPreparation,
  prepareFlatGeometryUpdate,
  prepareMeshGeometry,
  type ProcessedMeshGeometry,
  processMeshGeometry,
  updateFlatGeometry
} from './processing.js';
import type { HeightfieldMeshData } from './render-data.js';
import type { MeshRendererDevice } from './renderer-types.js';
import {
  createMeshGeometryResources,
  createMeshTextureResource,
  createMeshWhiteTexture,
  destroyMeshGeometryResources,
  destroyMeshTextureResource,
  uploadMeshGeometryBuffer,
  type MeshTextureResource
} from './resources.js';
export type { MeshRendererDevice } from './renderer-types.js';
import { planBufferUploads } from '../../gpu/buffer-upload-plan.js';
import { writeSharedInstanceBufferRanges } from '../../gpu/shared-instance-buffer.js';
import type * as bindings from '../../rendering/partition-resources.js';
import {
  acquirePartitionedStorage,
  DEFAULT_LAYER_UNIFORM_LENGTH,
  destroyPartitionUniformResources,
  getStorageBindGroups,
  writeChangedPartitionUniforms
} from '../../rendering/partition-resources.js';
import {
  createPreparationContext,
  PREPARATION_CHUNK_SIZE,
  runPreparation,
  runPreparationSync
} from '../../rendering/preparation.js';
import { GenerationTasks, type GenerationTask } from '../../structures/generation-tasks.js';
import { prepareHeightfieldIndices } from '../heightfield/topology.js';
import {
  createIdentityMarkerBytes,
  heightfieldGrid,
  heightfieldPreparationWorkIsBounded,
  heightfieldTopologyWorkIsBounded,
  meshSource,
  meshUpload,
  requiresMeshPreparation,
  retainGeometryUploadRanges,
  sameMeshGeometrySource,
  sameMeshSources
} from './preparation.js';
import type {
  MeshLayerResources,
  MeshAttributeUploadOptions,
  MeshInstanceSource,
  CPUMeshLayerResources,
  HeightfieldLayerResources,
  RenderableMeshResources,
  TextureBindGroup,
  MeshPreparation,
  PreparedMesh,
  PendingGeometry,
  PreparedGeometry
} from './renderer-types.js';

const IDENTITY_MARKER_BYTES = createIdentityMarkerBytes();
// Cap upload calls when a source vertex maps to scattered triangle corners.
const MAX_INDEXED_FLAT_UPLOAD_RANGES = 64;

/** Deferred mesh-only GPU ownership and draw orchestration. */
export class MeshRenderer {
  readonly #device: MeshRendererDevice;
  #meshCompiler?: MeshGPUCompiler;
  #meshComputeDisabled = false;
  readonly #meshStates = new Set<MeshGPUState>();
  readonly #heightfieldCompiler?: HeightfieldGPUCompiler;
  readonly #heightfieldStates = new Set<HeightfieldGPUState>();
  readonly #instanceLayers = new Map<HTMLElement, bindings.PartitionedStorage>();
  readonly #layers = new Map<HTMLElement, RenderableMeshResources>();
  readonly #pending = new GenerationTasks<HTMLElement, PendingGeometry>();
  readonly #prepared = new Map<HTMLElement, PreparedGeometry>();
  #pickIdScratch = new Uint32Array(1);
  readonly #pipelines: MeshPipelines;
  readonly #sampler: SceneGPUSampler;
  readonly #uniformScratch = new Float32Array(DEFAULT_LAYER_UNIFORM_LENGTH);
  readonly #matrixScratch = new Float64Array(16);
  readonly #whiteTexture: SceneGPUTexture;
  readonly #onFailure: (error: unknown) => void;
  readonly #requestRender: () => void;

  constructor(
    device: MeshRendererDevice,
    format: string,
    callbacks: { readonly onFailure?: (error: unknown) => void; readonly requestRender?: () => void } = {}
  ) {
    this.#device = device;
    this.#onFailure = callbacks.onFailure ?? (() => undefined);
    this.#requestRender = callbacks.requestRender ?? (() => undefined);
    this.#pipelines = createMeshPipelines(device, format);
    this.#sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.#whiteTexture = createMeshWhiteTexture(device);
    if (supportsSceneGPUCompute(device)) {
      try {
        this.#heightfieldCompiler = new HeightfieldGPUCompiler(device);
      } catch {
        // Heightfield compute is an optional optimization; regular meshes still render without it.
        this.#heightfieldCompiler = undefined;
      }
    }
  }

  prepare(item: MeshRenderItem, projection: Matrix4): void {
    if (!isReadyMesh(item)) {
      this.#cancelLayerPreparations(item.layer);
      return this.#retireInstanceResources(item.layer);
    }
    this.#installPrepared(item);
    const { heightfield } = item.data;
    if (heightfield) {
      const compiler = this.#heightfieldCompiler;
      if (!compiler) this.#prepareHeightfieldFallback(item, projection, heightfield);
      else if (this.#prepareHeightfield(item.layer, heightfield, compiler)) this.#prepareInstances(item, projection);
      else this.#ensureInstanceResources(item);
      return;
    }
    if (this.#prepareComputedMesh(item, projection)) return;
    const existing = this.#getMeshResources(item.layer);
    const processed = this.#processGeometry(item, existing);
    const resources = processed ? this.#synchronizeGeometryResources(item, processed, existing) : existing;
    if (resources) this.#prepareRetainedMesh(item, projection, resources);
  }

  /** Reports whether the current mesh generation has drawable GPU data installed. */
  readyFor(item: MeshRenderItem): boolean {
    if (!isReadyMesh(item)) return true;
    const heightfield = item.data.heightfield;
    const resources = this.#layers.get(item.layer);
    if (!resources) return false;
    const current = 'state' in resources ? resources.state.source : resources.heightfieldSource;
    if (heightfield) return current !== undefined && sameHeightfieldSource(current, heightfield);
    return !current && 'source' in resources && sameMeshGeometrySource(resources.source, item);
  }

  #processGeometry(item: MeshRenderItem, existing: MeshLayerResources | undefined): ProcessedMeshGeometry | null {
    if (existing?.processed && !existing.heightfieldSource && sameMeshGeometrySource(existing.source, item)) {
      this.#pending.cancel(item.layer);
      return existing.processed;
    }
    if (requiresMeshPreparation(item.data)) {
      this.#scheduleMeshPreparation(item, existing);
      return null;
    }
    this.#pending.cancel(item.layer);
    return canUpdateMesh(existing, item.data.topologyVersion)
      ? updateFlatGeometry(item.data, existing.processed)
      : processMeshGeometry(item.data);
  }

  #scheduleMeshPreparation(item: MeshRenderItem, existing: MeshLayerResources | undefined): void {
    const source = meshSource(item);
    const current = this.#pending.get(item.layer);
    if (current?.kind === 'mesh' && sameMeshSources(current.source, source)) return;
    const preparationItem = retainGeometryUploadRanges(item, current?.kind === 'mesh' ? current.item : undefined);
    const task = this.#pending.start(item.layer, { kind: 'mesh', item: preparationItem, source });
    const context = createPreparationContext(task.isCurrent);
    const work = canUpdateMesh(existing, item.data.topologyVersion)
      ? prepareFlatGeometryUpdate(preparationItem.data, existing.processed, context)
      : prepareMeshGeometry(preparationItem.data, context);
    this.#observePreparation(task, work, processed => this.#publishMeshPreparation(task, processed, existing));
  }

  #publishMeshPreparation(
    task: GenerationTask<MeshPreparation>,
    processed: ProcessedMeshGeometry | null | undefined,
    existing: MeshLayerResources | undefined
  ): void {
    if (processed === undefined) return;
    const { item, source } = task.value;
    if (processed === null) {
      task.complete();
      return;
    }
    if (canUpdateMesh(existing, source.topologyVersion) && this.#layers.get(item.layer) === existing) {
      this.#uploadChangedBuffers(existing, processed, item);
      if (!task.complete()) return;
      existing.processed = processed;
      existing.source = source;
      this.#requestRender();
      return;
    }
    this.#stageGeometry(item.layer, task, { kind: 'mesh', ...this.#allocateMesh(processed, source) });
  }

  #observePreparation<Result>(
    task: GenerationTask<unknown>,
    work: Promise<Result>,
    publish: (result: Result) => void
  ): void {
    void work
      .then(result => {
        if (task.isCurrent()) publish(result);
      })
      .catch((error: unknown) => {
        if (task.fail()) this.#onFailure(error);
      });
  }

  #stageGeometry(layer: HTMLElement, task: GenerationTask<unknown>, prepared: PreparedGeometry): void {
    if (!task.complete()) {
      this.#destroyPrepared(prepared);
      return;
    }
    this.#prepared.set(layer, prepared);
    this.#requestRender();
  }

  #installPrepared(item: MeshRenderItem): void {
    const { layer } = item;
    const prepared = this.#prepared.get(layer);
    if (!prepared) return;
    this.#prepared.delete(layer);
    if (!matchesPreparedGeometry(prepared, item)) {
      this.#destroyPrepared(prepared);
    } else if (prepared.kind === 'refresh') {
      uploadHeightfieldRefresh(this.#device, prepared);
    } else if (prepared.kind === 'topology') {
      this.#installGeometry(layer, prepared);
    } else if (prepared.kind === 'fallback') {
      this.#installCPUMesh(layer, { ...prepared, source: meshSource(item, prepared.processed) }, item.data.heightfield);
    } else {
      this.#installCPUMesh(layer, prepared);
    }
  }

  #prepareRetainedMesh(item: MeshRenderItem, projection: Matrix4, resources: MeshLayerResources): void {
    this.#synchronizeTexture(resources, item.data.texture);
    this.#prepareInstances(item, projection);
  }

  #prepareInstances(item: MeshRenderItem, projection: Matrix4): void {
    const layer = this.#ensureInstanceResources(item);
    if (layer) this.#writeUniforms(layer, item, projection);
  }

  #cancelLayerPreparations(layer: HTMLElement): void {
    this.#pending.cancel(layer);
    const prepared = this.#prepared.get(layer);
    if (prepared) this.#destroyPrepared(prepared);
    this.#prepared.delete(layer);
  }

  #synchronizeGeometryResources(
    item: MeshRenderItem,
    processed: ProcessedMeshGeometry,
    existing: MeshLayerResources | undefined
  ): MeshLayerResources {
    if (!canUpdateMesh(existing, item.data.topologyVersion)) {
      return this.#installCPUMesh(item.layer, this.#allocateMesh(processed, meshSource(item)));
    }
    this.#uploadChangedBuffers(existing, processed, item);
    existing.processed = processed;
    existing.source = meshSource(item);
    return existing;
  }

  #allocateMesh<Source>(processed: ProcessedMeshGeometry, source: Source): PreparedMesh<Source> {
    return { geometry: createMeshGeometryResources(this.#device, meshUpload(processed)), processed, source };
  }

  #installCPUMesh(
    layer: HTMLElement,
    prepared: PreparedMesh,
    heightfieldSource?: HeightfieldMeshData
  ): CPUMeshLayerResources {
    const replacement = {
      geometry: prepared.geometry,
      processed: prepared.processed,
      source: prepared.source,
      heightfieldSource,
      textureBindGroups: new WeakMap<SceneGPURenderPipeline, TextureBindGroup>()
    };
    this.#installGeometry(layer, replacement);
    return replacement;
  }

  #installGeometry(layer: HTMLElement, replacement: RenderableMeshResources): void {
    const previous = this.#layers.get(layer);
    if (previous) {
      this.#destroyGeometry(previous);
      if ('source' in previous) {
        if ('source' in replacement) replacement.texture = previous.texture;
        else destroyMeshTextureResource(previous.texture);
      }
    }
    if ('state' in replacement) this.#heightfieldStates.add(replacement.state);
    else if (replacement.computation) this.#meshStates.add(replacement.computation);
    this.#layers.set(layer, replacement);
  }

  #synchronizeTexture(resources: MeshLayerResources, texture: ImageBitmap | null): void {
    if (resources.texture?.source === texture) return;
    destroyMeshTextureResource(resources.texture);
    resources.texture = texture ? createMeshTextureResource(this.#device, texture) : undefined;
  }

  encodeCompute(encoder: gpu.SceneGPUCommandEncoder): void {
    this.#heightfieldCompiler?.encode(encoder, this.#heightfieldStates);
    this.#meshCompiler?.encode(encoder, this.#meshStates);
  }

  #prepareComputedMesh(item: MeshRenderItem, projection: Matrix4): boolean {
    if (this.#meshComputeDisabled || !supportsSceneGPUCompute(this.#device)) return false;
    if (!meshGPUIsEligible(item.data, this.#device)) return false;
    const compiler = this.#getMeshCompiler(this.#device);
    if (!compiler) return false;
    this.#pending.cancel(item.layer);
    let resources = this.#getMeshResources(item.layer);
    if (resources?.computation && sameMeshGPUTopology(resources.computation, item.data)) {
      compiler.update(resources.computation, item.data);
      resources.source = meshSource(item);
    } else {
      const computation = compiler.create(item.data);
      resources = {
        computation,
        geometry: computation.geometry,
        source: meshSource(item),
        textureBindGroups: new WeakMap()
      };
      this.#installGeometry(item.layer, resources);
    }
    this.#prepareRetainedMesh(item, projection, resources);
    return true;
  }

  #getMeshCompiler(device: gpu.SceneGPUComputeDevice): MeshGPUCompiler | undefined {
    if (!this.#meshCompiler) {
      try {
        this.#meshCompiler = new MeshGPUCompiler(device);
      } catch {
        this.#meshComputeDisabled = true;
      }
    }
    return this.#meshCompiler;
  }

  #prepareHeightfield(
    layer: HTMLElement,
    source: HeightfieldMeshData,
    compiler: HeightfieldGPUCompiler
  ): HeightfieldGPUState | undefined {
    const resources = this.#layers.get(layer);
    const retained = resources && 'state' in resources ? resources.state : undefined;
    if (retained && sameHeightfieldTopology(retained.source, source)) {
      this.#pending.cancel(layer);
      if (!sameHeightfieldSource(retained.source, source)) compiler.update(retained, source);
      return retained;
    }
    if (!heightfieldTopologyWorkIsBounded(source)) {
      this.#scheduleHeightfieldIndices(layer, source, compiler);
      return retained;
    }
    this.#pending.cancel(layer);
    const state = compiler.create(source);
    this.#installGeometry(layer, createHeightfieldResources(state));
    return state;
  }

  #scheduleHeightfieldIndices(layer: HTMLElement, source: HeightfieldMeshData, compiler: HeightfieldGPUCompiler): void {
    const current = this.#pending.get(layer);
    if (current?.kind === 'topology' && sameHeightfieldTopology(current.source, source)) {
      current.source = source;
      return;
    }
    const task = this.#pending.start(layer, { kind: 'topology', source });
    const work = prepareHeightfieldIndices(source.rows, source.columns, createPreparationContext(task.isCurrent));
    this.#observePreparation(task, work, indices => {
      if (!indices) return;
      const resources = createHeightfieldResources(compiler.create(task.value.source, indices));
      this.#stageGeometry(layer, task, { kind: 'topology', ...resources });
    });
  }

  #prepareHeightfieldFallback(item: MeshRenderItem, projection: Matrix4, source: HeightfieldMeshData): void {
    const existing = this.#getMeshResources(item.layer);
    if (existing?.processed && existing.heightfieldSource?.heights === source.heights) {
      if (sameHeightfieldSource(existing.heightfieldSource, source)) this.#pending.cancel(item.layer);
      else this.#refreshHeightfield(item.layer, existing, source);
      this.#prepareRetainedMesh(item, projection, existing);
      return;
    }
    if (heightfieldPreparationWorkIsBounded(source)) {
      this.#prepareBoundedHeightfieldFallback(item, projection, source);
      return;
    }
    this.#scheduleHeightfieldFallback(item.layer, source);
    if (existing) this.#prepareRetainedMesh(item, projection, existing);
  }

  #refreshHeightfield(layer: HTMLElement, resources: CPUMeshLayerResources, source: HeightfieldMeshData): void {
    const current = this.#pending.get(layer);
    if (current?.kind === 'fallback' && sameHeightfieldSource(current.source, source)) return;
    const work = normalRegion(source, changedRegion(resources.heightfieldSource, source));
    const steps = refreshHeightfield(source, resources.processed, work);
    if (work.width * work.height <= PREPARATION_CHUNK_SIZE) {
      this.#pending.cancel(layer);
      runPreparationSync(steps);
      uploadHeightfieldRefresh(this.#device, { resources, source, work });
      return;
    }
    const task = this.#pending.start(layer, { kind: 'fallback', source });
    const preparation = runPreparation(steps, createPreparationContext(task.isCurrent));
    this.#observePreparation(task, preparation, region => {
      if (region) this.#stageGeometry(layer, task, { kind: 'refresh', source, resources, work: region });
    });
  }

  #prepareBoundedHeightfieldFallback(item: MeshRenderItem, projection: Matrix4, source: HeightfieldMeshData): void {
    this.#pending.cancel(item.layer);
    const processed = processMeshGeometry({ ...compileHeightfield(heightfieldGrid(source)), uvs: null });
    if (!processed) return;
    const prepared = this.#allocateMesh(processed, meshSource(item, processed));
    const resources = this.#installCPUMesh(item.layer, prepared, source);
    this.#prepareRetainedMesh(item, projection, resources);
  }

  #scheduleHeightfieldFallback(layer: HTMLElement, source: HeightfieldMeshData): void {
    const current = this.#pending.get(layer);
    if (current?.kind === 'fallback' && sameHeightfieldSource(current.source, source)) return;
    const task = this.#pending.start(layer, { kind: 'fallback', source });
    const context = createPreparationContext(task.isCurrent);
    const work = prepareHeightfield(heightfieldGrid(source), context).then(compiled =>
      compiled ? continueMeshGeometryPreparation({ ...compiled, uvs: null }, context) : undefined
    );
    this.#observePreparation(task, work, processed => {
      if (processed) this.#stageGeometry(layer, task, { kind: 'fallback', ...this.#allocateMesh(processed, source) });
    });
  }

  #uploadChangedBuffers(
    resources: CPUMeshLayerResources,
    processed: ProcessedMeshGeometry,
    item: MeshRenderItem
  ): void {
    if (resources.processed === processed) return;
    const data = processed.geometryUploadRanges
      ? { ...item.data, geometryUploadRanges: processed.geometryUploadRanges }
      : item.data;
    const upload = meshUpload(processed);
    for (const attribute of MESH_FLOAT_ATTRIBUTES) {
      const changed =
        processed.geometryUploadRanges !== undefined
          ? processed.geometryUploadRanges.some(range => range.attribute === attribute)
          : resources.source.versions[attribute] !== data.geometryVersions[attribute] ||
            resources.source[attribute] !== data[attribute] ||
            (attribute === 'normals' && resources.processed.normals !== processed.normals);
      this.#uploadAttribute({
        attribute,
        buffer: resources.geometry[attribute],
        changed,
        historyComplete:
          processed.geometryUploadRanges !== undefined ||
          hasVersionedRangeCoverage(
            data.geometryUploadBaseVersions?.[attribute],
            data.geometryVersions[attribute],
            resources.source.versions[attribute]
          ),
        data,
        values: upload[attribute]
      });
    }
  }

  #uploadAttribute(options: MeshAttributeUploadOptions): void {
    const { attribute, buffer, changed, data, historyComplete, values } = options;
    if (!changed) return;
    if (!historyComplete) {
      uploadMeshGeometryBuffer({ buffer, device: this.#device, values });
      return;
    }
    const ranges = planBufferUploads({
      byteLength: values.byteLength,
      maxWrites: data.indices !== null && data.normals === null ? MAX_INDEXED_FLAT_UPLOAD_RANGES : undefined,
      ranges: data.geometryUploadRanges.filter(range => range.attribute === attribute)
    });
    for (const range of ranges) uploadMeshGeometryBuffer({ buffer, device: this.#device, range, values });
  }

  draw(pass: SceneGPUIndexedDrawPass, item: MeshRenderItem, transparent: boolean): void {
    const pipelines = this.#pipelines[item.data.shading ?? 'lit'];
    const pipeline = transparent ? pipelines.transparent : pipelines.opaque;
    this.#drawMesh({ item, pass, pipeline });
  }

  /** Draws the prepared mesh through the matching ID pipeline. */
  drawPick(options: {
    readonly item: MeshRenderItem;
    readonly pass: SceneGPUIndexedDrawPass;
    readonly pickId: number;
    readonly pipelines: PickPipelinePair;
    readonly transparent: boolean;
  }): void {
    const { item, pass, pickId, pipelines, transparent } = options;
    const pipeline = transparent ? pipelines.transparent : pipelines.opaque;
    this.#drawMesh({ item, pass, pickId, pipeline });
  }

  #drawMesh(options: {
    readonly item: MeshRenderItem;
    readonly pass: SceneGPUIndexedDrawPass;
    readonly pickId?: number;
    readonly pipeline: SceneGPURenderPipeline;
  }): void {
    const { item, pass, pickId, pipeline } = options;
    if (!isReadyMesh(item)) return;
    const resources = this.#layers.get(item.layer);
    const layer = this.#instanceLayers.get(item.layer);
    const count = getPickItemCount(item);
    if (!resources || !layer || count === 0) return;
    const texture = ('texture' in resources ? resources.texture?.texture : undefined) ?? this.#whiteTexture;
    bindMeshVertexBuffers(pass, resources.geometry);
    layer.partitions.forEach(partition => {
      const recordCount = getActivePartitionRecordCount(count, partition);
      if (recordCount === 0) return;
      if (pickId !== undefined) {
        this.#pickIdScratch[0] = pickId + partition.firstRecord;
        // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- @hotpath Each partition retains an independent ID base.
        this.#device.queue.writeBuffer(partition.uniform, PICK_UNIFORM_OFFSETS.mesh, this.#pickIdScratch);
      }
      this.#bindMesh(pass, { partition, pipeline, resources, texture });
      if (resources.geometry.index) {
        pass.setIndexBuffer(resources.geometry.index, 'uint32');
        pass.drawIndexed(resources.geometry.indexCount, recordCount);
      } else pass.draw(resources.geometry.vertexCount, recordCount);
    });
  }

  prune(liveLayers: ReadonlySet<HTMLElement>): void {
    for (const [layer, resources] of this.#layers) {
      if (liveLayers.has(layer)) continue;
      this.#destroyGeometry(resources);
      destroyMeshTextureResource('texture' in resources ? resources.texture : undefined);
      this.#layers.delete(layer);
    }
    for (const layer of this.#instanceLayers.keys()) {
      if (!liveLayers.has(layer)) this.#retireInstanceResources(layer);
    }
    this.#pending.retain(liveLayers);
    for (const layer of this.#prepared.keys()) {
      if (!liveLayers.has(layer)) this.#cancelLayerPreparations(layer);
    }
  }

  disconnect(): void {
    this.prune(new Set());
    this.#whiteTexture.destroy?.();
  }

  #ensureInstanceResources(item: MeshRenderItem): bindings.PartitionedStorage | undefined {
    const source = meshInstanceSource(item);
    if (!source || source.count === 0) {
      this.#retireStaleHiddenInstances(item.layer, source);
      return undefined;
    }
    const existing = this.#instanceLayers.get(item.layer);
    const { bytes, ranges } = source;
    const byteLength = getMarkerInstanceByteLength(source, existing?.instance);
    if (
      !existing ||
      existing.instance.byteLength !== byteLength ||
      (existing.instance.bytes !== bytes && !existing.instance.tryReassign(bytes))
    ) {
      return this.#replaceInstanceResources(item.layer, bytes, byteLength);
    }
    writeSharedInstanceBufferRanges({ bytes, device: this.#device, lease: existing.instance, ranges });
    return existing;
  }

  #retireStaleHiddenInstances(layer: HTMLElement, source: MeshInstanceSource | undefined): void {
    const existing = this.#instanceLayers.get(layer);
    // Hidden edits and source swaps can consume upload ranges before the mesh returns.
    if (existing && (source?.bytes !== existing.instance.bytes || source.ranges.length > 0)) {
      this.#retireInstanceResources(layer);
    }
  }

  #replaceInstanceResources(layer: HTMLElement, bytes: Uint8Array, byteLength: number): bindings.PartitionedStorage {
    const resources = acquirePartitionedStorage(this.#device, bytes, {
      byteLength,
      onValidationError: this.#onFailure,
      primitiveRecordCount: 1,
      stride: MARKER.stride
    });
    this.#retireInstanceResources(layer);
    this.#instanceLayers.set(layer, resources);
    return resources;
  }

  #retireInstanceResources(layer: HTMLElement): void {
    const resources = this.#instanceLayers.get(layer);
    if (!resources) return;
    destroyPartitionUniformResources(resources);
    this.#instanceLayers.delete(layer);
  }

  #writeUniforms(resources: bindings.PartitionedStorage, item: MeshRenderItem, projection: Matrix4): void {
    const count = getPickItemCount(item);
    const uniforms = this.#uniformScratch;
    uniforms.fill(0);
    writeMat4ToFloat32(uniforms, multiplyMat4Into(projection, item.frameMatrix, this.#matrixScratch));
    writeFrameNormalTransform(uniforms, item.frameMatrix);
    uniforms.set(item.data.color, 32);
    uniforms[35] = item.data.color[3] * (item.opacity ?? 1);
    for (const partition of resources.partitions) {
      if (partition.firstRecord >= count) break;
      writeChangedPartitionUniforms(this.#device, partition, uniforms);
    }
  }

  #bindMesh(
    pass: SceneGPUIndexedDrawPass,
    options: {
      readonly partition: bindings.LayerPartitionResources;
      readonly pipeline: SceneGPURenderPipeline;
      readonly resources: RenderableMeshResources;
      readonly texture: SceneGPUTexture;
    }
  ): void {
    const { partition, pipeline, resources, texture } = options;
    const groups = getStorageBindGroups(this.#device, pipeline, partition);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, groups[0]);
    pass.setBindGroup(1, groups[1]);
    pass.setBindGroup(2, this.#getTextureBindGroup(resources, pipeline, texture));
  }

  #getTextureBindGroup(
    resources: RenderableMeshResources,
    pipeline: SceneGPURenderPipeline,
    texture: SceneGPUTexture
  ): SceneGPUBindGroup {
    const cached = resources.textureBindGroups.get(pipeline);
    if (cached?.texture === texture) return cached.bindGroup;
    const bindGroup = this.#device.createBindGroup({
      layout: pipeline.getBindGroupLayout(2),
      entries: [
        { binding: 0, resource: this.#sampler },
        { binding: 1, resource: texture.createView() }
      ]
    });
    resources.textureBindGroups.set(pipeline, { bindGroup, texture });
    return bindGroup;
  }

  #destroyGeometry(resources: RenderableMeshResources): void {
    destroyMeshGeometryResources(resources.geometry);
    if ('state' in resources) {
      this.#heightfieldStates.delete(resources.state);
      this.#heightfieldCompiler?.destroy(resources.state);
    } else if (resources.computation) {
      this.#meshStates.delete(resources.computation);
      this.#meshCompiler?.destroy(resources.computation);
    }
  }

  #destroyPrepared(prepared: PreparedGeometry): void {
    if (prepared.kind === 'topology') this.#destroyGeometry(prepared);
    else if (prepared.kind !== 'refresh') destroyMeshGeometryResources(prepared.geometry);
  }

  #getMeshResources(layer: HTMLElement): MeshLayerResources | undefined {
    const resources = this.#layers.get(layer);
    return resources && 'source' in resources ? resources : undefined;
  }
}

function canUpdateMesh(
  resources: MeshLayerResources | undefined,
  topologyVersion: number
): resources is CPUMeshLayerResources {
  return (
    resources?.processed !== undefined &&
    !resources.heightfieldSource &&
    resources.source.topologyVersion === topologyVersion
  );
}

function matchesPreparedGeometry(prepared: PreparedGeometry, item: MeshRenderItem): boolean {
  const source = item.data.heightfield;
  if (prepared.kind === 'mesh') return !source && sameMeshGeometrySource(prepared.source, item);
  if (!source) return false;
  // A newer sample publication can use the prepared indices and refresh the input buffers.
  return prepared.kind === 'topology'
    ? sameHeightfieldTopology(prepared.state.source, source)
    : sameHeightfieldSource(prepared.source, source);
}

function isReadyMesh(item: MeshRenderItem): boolean {
  return item.data.ready && !item.data.geometryError;
}

function createHeightfieldResources(state: HeightfieldGPUState): HeightfieldLayerResources {
  return { geometry: state.geometry, state, textureBindGroups: new WeakMap() };
}

function meshInstanceSource(item: MeshRenderItem): MeshInstanceSource | undefined {
  if (item.data.identityInstance) {
    return {
      bytes: IDENTITY_MARKER_BYTES,
      count: 1,
      ranges: []
    };
  }
  const instances = item.instances;
  const bytes = instances?.bytes;
  return instances?.ready && bytes && bytes.byteLength > 0
    ? { bytes, count: instances.count, ranges: instances.uploadRanges }
    : undefined;
}

function bindMeshVertexBuffers(pass: SceneGPUIndexedDrawPass, geometry: RenderableMeshResources['geometry']): void {
  pass.setVertexBuffer(0, geometry.positions);
  pass.setVertexBuffer(1, geometry.normals);
  pass.setVertexBuffer(2, geometry.uvs);
  pass.setVertexBuffer(3, geometry.colors);
}
