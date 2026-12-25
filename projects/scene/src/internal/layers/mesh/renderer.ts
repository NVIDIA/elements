// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { supportsSceneGPUCompute, type SceneGPUCommandEncoder } from '../../gpu/platform.js';
import type {
  SceneGPUIndexedDrawPass,
  SceneGPUBindGroup,
  SceneGPUBindGroupDescriptor,
  SceneGPUBuffer,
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
import { MeshGPUCompiler, meshGPUIsEligible, sameMeshGPUTopology, type MeshGPUState } from './gpu.js';
import { createMeshPipelines, type MeshPipelines } from './pipelines.js';
import {
  continueMeshGeometryPreparation,
  prepareFlatGeometryUpdate,
  prepareMeshGeometry,
  processMeshGeometry,
  updateFlatGeometry,
  type ProcessedMeshGeometry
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
import { acquireSharedInstanceBuffer, writeSharedInstanceBufferRanges } from '../../gpu/shared-instance-buffer.js';
import type { SharedInstanceBufferLease } from '../../gpu/shared-instance-buffer.js';
import { hasSameUniformValues } from '../../rendering/partition-resources.js';
import {
  createPartitionUniformResources,
  destroyPartitionUniformResources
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
  meshSourceFromProcessed,
  meshUpload,
  requiresMeshPreparation,
  retainGeometryUploadRanges,
  sameMeshGeometrySource,
  sameMeshSources,
  type MeshGeometrySource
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

const BUFFER_COPY_DST = 0x08;
const BUFFER_UNIFORM = 0x40;
const IDENTITY_MARKER_BYTES = createIdentityMarkerBytes();
type LayerBindGroups = readonly [SceneGPUBindGroup, SceneGPUBindGroup];
interface LayerResources {
  readonly instance: SharedInstanceBufferLease;
  readonly partitions: readonly LayerPartitionResources[];
}

interface LayerPartitionResources {
  readonly bindGroups: WeakMap<SceneGPURenderPipeline, LayerBindGroups>;
  readonly buffer: SceneGPUBuffer;
  readonly firstRecord: number;
  readonly recordCount: number;
  readonly uniform: SceneGPUBuffer;
  readonly uniformValues: Float32Array;
}

// Cap upload calls when a source vertex maps to scattered triangle corners.
const MAX_INDEXED_FLAT_UPLOAD_RANGES = 64;

interface ReplaceGeometryResourcesOptions {
  readonly existing: MeshLayerResources | undefined;
  readonly heightfieldSource?: HeightfieldMeshData;
  readonly layer: HTMLElement;
  readonly prepared: PreparedMesh;
}

interface PublishMeshPreparationOptions {
  readonly existing: MeshLayerResources | undefined;
  readonly item: MeshRenderItem;
  readonly task: GenerationTask<MeshPreparation>;
  readonly processed: ProcessedMeshGeometry | null | undefined;
}

interface PublishMeshUpdateOptions {
  readonly existing: CPUMeshLayerResources;
  readonly item: MeshRenderItem;
  readonly task: GenerationTask<MeshPreparation>;
  readonly processed: ProcessedMeshGeometry;
}

/** Deferred mesh-only GPU ownership and draw orchestration. */
export class MeshRenderer {
  readonly #device: MeshRendererDevice;
  #meshCompiler?: MeshGPUCompiler;
  #meshComputeDisabled = false;
  readonly #meshStates = new Set<MeshGPUState>();
  readonly #heightfieldCompiler?: HeightfieldGPUCompiler;
  readonly #heightfieldStates = new Set<HeightfieldGPUState>();
  readonly #heightfields = new Map<HTMLElement, HeightfieldLayerResources>();
  readonly #instanceLayers = new Map<HTMLElement, LayerResources>();
  readonly #layers = new Map<HTMLElement, MeshLayerResources>();
  readonly #pending = new GenerationTasks<HTMLElement, PendingGeometry>();
  readonly #prepared = new Map<HTMLElement, PreparedGeometry>();
  #pickIdScratch = new Uint32Array(1);
  readonly #pipelines: MeshPipelines;
  readonly #sampler: SceneGPUSampler;
  readonly #uniformScratch = new Float32Array(40);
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
    if (item.data.heightfield && this.#heightfieldCompiler) {
      this.#prepareHeightfield(item, projection);
      return;
    }
    if (item.data.heightfield) {
      this.#prepareHeightfieldFallback(item, projection, item.data.heightfield);
      return;
    }
    if (this.#prepareComputedMesh(item, projection)) return;
    const existing = this.#layers.get(item.layer);
    const processed = this.#processGeometry(item, existing);
    const resources = processed ? this.#synchronizeGeometryResources(item, processed, existing) : existing;
    if (resources) this.#prepareRetainedMesh(item, projection, resources);
  }

  /** Reports whether the current mesh generation has drawable GPU data installed. */
  readyFor(item: MeshRenderItem): boolean {
    if (!isReadyMesh(item)) return true;
    const heightfield = item.data.heightfield;
    if (heightfield && this.#heightfieldCompiler) {
      const resources = this.#heightfields.get(item.layer);
      return Boolean(resources && sameHeightfieldSource(resources.state.source, heightfield));
    }
    const resources = this.#layers.get(item.layer);
    if (heightfield) {
      return Boolean(resources?.heightfieldSource && sameHeightfieldSource(resources.heightfieldSource, heightfield));
    }
    return Boolean(resources && !resources.heightfieldSource && sameMeshGeometrySource(resources.source, item));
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
    if (
      !existing?.processed ||
      existing.heightfieldSource ||
      existing.source.topologyVersion !== item.data.topologyVersion
    ) {
      return processMeshGeometry(item.data);
    }
    return updateFlatGeometry(item.data, existing.processed);
  }

  #scheduleMeshPreparation(item: MeshRenderItem, existing: MeshLayerResources | undefined): void {
    const source = meshSource(item);
    const current = this.#pending.get(item.layer);
    if (current?.kind === 'mesh' && sameMeshSources(current.source, source)) return;
    const preparationItem = retainGeometryUploadRanges(item, current?.kind === 'mesh' ? current.item : undefined);
    const task = this.#pending.start(item.layer, { kind: 'mesh', item: preparationItem, source });
    const context = createPreparationContext(task.isCurrent);
    const work =
      existing?.processed &&
      !existing.heightfieldSource &&
      existing.source.topologyVersion === item.data.topologyVersion
        ? prepareFlatGeometryUpdate(preparationItem.data, existing.processed, context)
        : prepareMeshGeometry(preparationItem.data, context);
    void work
      .then(processed => this.#publishMeshPreparation({ existing, item: preparationItem, task, processed }))
      .catch((error: unknown) => {
        if (task.fail()) this.#onFailure(error);
      });
  }

  #publishMeshPreparation(options: PublishMeshPreparationOptions): void {
    const { existing, item, task, processed } = options;
    if (processed === undefined || !task.isCurrent()) return;
    if (processed === null) {
      task.complete();
      return;
    }
    if (existing && this.#canUpdatePreparedMesh(existing, task.value.source, item.layer)) {
      this.#publishMeshUpdate({ existing, item, task, processed });
      return;
    }
    const geometry = createMeshGeometryResources(this.#device, meshUpload(processed));
    this.#stageGeometry(item.layer, task, { kind: 'mesh', geometry, processed, source: task.value.source });
  }

  #publishMeshUpdate(options: PublishMeshUpdateOptions): void {
    const { existing, item, task, processed } = options;
    this.#uploadChangedBuffers(existing, processed, item);
    if (!task.complete()) return;
    existing.processed = processed;
    existing.source = task.value.source;
    this.#requestRender();
  }

  #canUpdatePreparedMesh(
    existing: MeshLayerResources,
    source: MeshGeometrySource,
    layer: HTMLElement
  ): existing is CPUMeshLayerResources {
    return (
      existing.processed !== undefined &&
      !existing.heightfieldSource &&
      existing.source.topologyVersion === source.topologyVersion &&
      this.#layers.get(layer) === existing
    );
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
      this.#installHeightfield(layer, prepared);
    } else if (prepared.kind === 'fallback') {
      this.#replaceGeometryResources({
        existing: this.#layers.get(layer),
        layer,
        heightfieldSource: item.data.heightfield,
        prepared: { ...prepared, source: meshSourceFromProcessed(item, prepared.processed) }
      });
    } else {
      this.#replaceGeometryResources({ existing: this.#layers.get(layer), layer, prepared });
    }
  }

  #prepareRetainedMesh(item: MeshRenderItem, projection: Matrix4, resources: MeshLayerResources): void {
    this.#synchronizeTexture(resources, item.data.texture);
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
    if (
      !existing?.processed ||
      existing.heightfieldSource ||
      existing.source.topologyVersion !== item.data.topologyVersion
    ) {
      return this.#replaceGeometryResources({
        existing,
        layer: item.layer,
        prepared: {
          geometry: createMeshGeometryResources(this.#device, meshUpload(processed)),
          processed,
          source: meshSource(item)
        }
      });
    }
    this.#uploadChangedBuffers(existing, processed, item);
    existing.processed = processed;
    existing.source = meshSource(item);
    return existing;
  }

  #replaceGeometryResources(options: ReplaceGeometryResourcesOptions): MeshLayerResources {
    const { existing, heightfieldSource, layer, prepared } = options;
    if (existing) this.#destroyGeometry(existing);
    this.#retireHeightfield(layer);
    const replacement: MeshLayerResources = {
      geometry: prepared.geometry,
      processed: prepared.processed,
      source: prepared.source,
      textureBindGroups: new WeakMap<SceneGPURenderPipeline, TextureBindGroup>()
    };
    if (existing?.texture) replacement.texture = existing.texture;
    if (heightfieldSource) replacement.heightfieldSource = heightfieldSource;
    this.#layers.set(layer, replacement);
    return replacement;
  }

  #synchronizeTexture(resources: MeshLayerResources, texture: ImageBitmap | null): void {
    if (resources.texture?.source === texture) return;
    destroyMeshTextureResource(resources.texture);
    resources.texture = texture ? createMeshTextureResource(this.#device, texture) : undefined;
  }

  encodeCompute(encoder: SceneGPUCommandEncoder): void {
    this.#heightfieldCompiler?.encode(encoder, this.#heightfieldStates);
    this.#meshCompiler?.encode(encoder, this.#meshStates);
  }

  // eslint-disable-next-line max-statements -- Installation keeps source uploads, retained textures, and GPU ownership in one transition.
  #prepareComputedMesh(item: MeshRenderItem, projection: Matrix4): boolean {
    if (this.#meshComputeDisabled || !supportsSceneGPUCompute(this.#device)) return false;
    if (!meshGPUIsEligible(item.data, this.#device)) return false;
    const compiler = this.#getMeshCompiler();
    if (!compiler) return false;
    this.#pending.cancel(item.layer);
    let resources = this.#layers.get(item.layer);
    if (resources?.computation && sameMeshGPUTopology(resources.computation, item.data)) {
      compiler.update(resources.computation, item.data);
      resources.source = meshSource(item);
    } else {
      const computation = compiler.create(item.data);
      if (resources) this.#destroyGeometry(resources);
      resources = {
        computation,
        geometry: computation.geometry,
        source: meshSource(item),
        texture: resources?.texture,
        textureBindGroups: new WeakMap()
      };
      this.#meshStates.add(computation);
      this.#layers.set(item.layer, resources);
      this.#retireHeightfield(item.layer);
    }
    this.#prepareRetainedMesh(item, projection, resources);
    return true;
  }

  #getMeshCompiler(): MeshGPUCompiler | undefined {
    if (!this.#meshCompiler && supportsSceneGPUCompute(this.#device)) {
      try {
        this.#meshCompiler = new MeshGPUCompiler(this.#device);
      } catch {
        this.#meshComputeDisabled = true;
      }
    }
    return this.#meshCompiler;
  }

  // eslint-disable-next-line max-statements -- Topology preparation preserves the last valid generation.
  #prepareHeightfield(item: MeshRenderItem, projection: Matrix4): void {
    const source = item.data.heightfield;
    const compiler = this.#heightfieldCompiler;
    if (!source || !compiler) return;
    let resources = this.#heightfields.get(item.layer);
    if (!resources || !sameHeightfieldTopology(resources.state.source, source)) {
      if (heightfieldTopologyWorkIsBounded(source)) {
        this.#pending.cancel(item.layer);
        const state = compiler.create(source);
        resources = { geometry: state.geometry, state, textureBindGroups: new WeakMap() };
        this.#installHeightfield(item.layer, resources);
      } else {
        this.#scheduleHeightfieldIndices(item.layer, source);
        const retained = this.#ensureInstanceResources(item);
        if (retained && resources) this.#writeUniforms(retained, item, projection);
        return;
      }
    } else {
      this.#pending.cancel(item.layer);
      if (!sameHeightfieldSource(resources.state.source, source)) compiler.update(resources.state, source);
    }
    const layer = this.#ensureInstanceResources(item);
    if (layer) this.#writeUniforms(layer, item, projection);
  }

  #installHeightfield(layer: HTMLElement, resources: HeightfieldLayerResources): void {
    this.#retireHeightfield(layer);
    const previousMesh = this.#layers.get(layer);
    if (previousMesh) this.#destroyMeshLayerResources(previousMesh);
    this.#layers.delete(layer);
    this.#heightfieldStates.add(resources.state);
    this.#heightfields.set(layer, resources);
  }

  #scheduleHeightfieldIndices(layer: HTMLElement, source: HeightfieldMeshData): void {
    const current = this.#pending.get(layer);
    if (current?.kind === 'topology' && sameHeightfieldTopology(current.source, source)) {
      current.source = source;
      return;
    }
    const task = this.#pending.start(layer, { kind: 'topology', source });
    void prepareHeightfieldIndices(source.rows, source.columns, createPreparationContext(task.isCurrent))
      .then(indices => {
        if (!indices || !task.isCurrent()) return;
        const compiler = this.#heightfieldCompiler;
        if (!compiler) return;
        const state = compiler.create(task.value.source, indices);
        this.#stageGeometry(layer, task, {
          kind: 'topology',
          geometry: state.geometry,
          state,
          textureBindGroups: new WeakMap()
        });
      })
      .catch((error: unknown) => {
        if (task.fail()) this.#onFailure(error);
      });
  }

  #prepareHeightfieldFallback(item: MeshRenderItem, projection: Matrix4, source: HeightfieldMeshData): void {
    const existing = this.#layers.get(item.layer);
    if (existing?.processed && existing.heightfieldSource?.heights === source.heights) {
      if (sameHeightfieldSource(existing.heightfieldSource, source)) this.#pending.cancel(item.layer);
      else this.#refreshHeightfield(item.layer, existing, source);
      this.#prepareRetainedMesh(item, projection, existing);
      return;
    }
    if (heightfieldPreparationWorkIsBounded(source)) {
      this.#prepareBoundedHeightfieldFallback(item, projection, existing);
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
    void runPreparation(steps, createPreparationContext(task.isCurrent))
      .then(region => {
        if (region) this.#stageGeometry(layer, task, { kind: 'refresh', source, resources, work: region });
      })
      .catch((error: unknown) => {
        if (task.fail()) this.#onFailure(error);
      });
  }

  #prepareBoundedHeightfieldFallback(
    item: MeshRenderItem,
    projection: Matrix4,
    existing: MeshLayerResources | undefined
  ): void {
    const source = item.data.heightfield;
    if (!source) return;
    this.#pending.cancel(item.layer);
    const processed = processMeshGeometry({ ...compileHeightfield(heightfieldGrid(source)), uvs: null });
    if (!processed) return;
    const resources = this.#replaceGeometryResources({
      existing,
      heightfieldSource: source,
      layer: item.layer,
      prepared: {
        geometry: createMeshGeometryResources(this.#device, meshUpload(processed)),
        processed,
        source: meshSourceFromProcessed(item, processed)
      }
    });
    this.#prepareRetainedMesh(item, projection, resources);
  }

  #scheduleHeightfieldFallback(layer: HTMLElement, source: HeightfieldMeshData): void {
    const current = this.#pending.get(layer);
    if (current?.kind === 'fallback' && sameHeightfieldSource(current.source, source)) return;
    const task = this.#pending.start(layer, { kind: 'fallback', source });
    const context = createPreparationContext(task.isCurrent);
    void prepareHeightfield(heightfieldGrid(source), context)
      .then(compiled => (compiled ? continueMeshGeometryPreparation({ ...compiled, uvs: null }, context) : undefined))
      .then(processed => {
        if (!processed || !task.isCurrent()) return;
        const geometry = createMeshGeometryResources(this.#device, meshUpload(processed));
        this.#stageGeometry(layer, task, { kind: 'fallback', geometry, processed, source });
      })
      .catch((error: unknown) => {
        if (task.fail()) this.#onFailure(error);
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
    for (const attribute of ['positions', 'normals', 'uvs', 'colors'] as const) {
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
    const resources = this.#getRenderableResources(item.layer);
    const layer = this.#instanceLayers.get(item.layer);
    const count = getPickItemCount(item);
    if (!resources || !layer || count === 0) return;
    const texture = getMeshTexture(resources) ?? this.#whiteTexture;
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
      if (!liveLayers.has(layer)) {
        this.#destroyMeshLayerResources(resources);
        this.#layers.delete(layer);
      }
    }
    for (const [layer, resources] of this.#heightfields) {
      if (!liveLayers.has(layer)) {
        this.#destroyHeightfieldResources(resources);
        this.#heightfields.delete(layer);
      }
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

  #ensureInstanceResources(item: MeshRenderItem): LayerResources | undefined {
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

  #replaceInstanceResources(layer: HTMLElement, bytes: Uint8Array, byteLength: number): LayerResources {
    const instance = acquireSharedInstanceBuffer(this.#device, bytes, {
      byteLength,
      onValidationError: this.#onFailure,
      primitiveRecordCount: 1,
      stride: MARKER.stride
    });
    const uniformResources = createPartitionUniformResources({
      device: this.#device,
      instance,
      uniformLength: 40,
      uniformUsage: BUFFER_COPY_DST | BUFFER_UNIFORM
    });
    const resources = {
      partitions: uniformResources.map(partition => ({
        bindGroups: new WeakMap<SceneGPURenderPipeline, LayerBindGroups>(),
        ...partition
      })),
      instance
    };
    this.#retireInstanceResources(layer);
    this.#instanceLayers.set(layer, resources);
    return resources;
  }

  #retireInstanceResources(layer: HTMLElement): void {
    const resources = this.#instanceLayers.get(layer);
    if (!resources) return;
    destroyPartitionUniformResources(resources.instance, resources.partitions);
    this.#instanceLayers.delete(layer);
  }

  #writeUniforms(resources: LayerResources, item: MeshRenderItem, projection: Matrix4): void {
    const count = getPickItemCount(item);
    const uniforms = this.#uniformScratch;
    uniforms.fill(0);
    writeMat4ToFloat32(uniforms, multiplyMat4Into(projection, item.frameMatrix, this.#matrixScratch));
    writeFrameNormalTransform(uniforms, item.frameMatrix);
    uniforms.set(item.data.color, 32);
    uniforms[35] = item.data.color[3] * (item.opacity ?? 1);
    for (const partition of resources.partitions) {
      if (partition.firstRecord >= count) break;
      if (hasSameUniformValues(partition.uniformValues, uniforms)) continue;
      partition.uniformValues.set(uniforms);
      // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- @hotpath Each partition owns one uniform buffer.
      this.#device.queue.writeBuffer(partition.uniform, 0, uniforms);
    }
  }

  #bindMesh(
    pass: SceneGPUIndexedDrawPass,
    options: {
      readonly partition: LayerPartitionResources;
      readonly pipeline: SceneGPURenderPipeline;
      readonly resources: RenderableMeshResources;
      readonly texture: SceneGPUTexture;
    }
  ): void {
    const { partition, pipeline, resources, texture } = options;
    const groups = this.#getLayerBindGroups(partition, pipeline);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, groups[0]);
    pass.setBindGroup(1, groups[1]);
    pass.setBindGroup(2, this.#getTextureBindGroup(resources, pipeline, texture));
  }

  #getLayerBindGroups(partition: LayerPartitionResources, pipeline: SceneGPURenderPipeline): LayerBindGroups {
    const cached = partition.bindGroups.get(pipeline);
    if (cached) return cached;
    const groups: LayerBindGroups = [
      this.#createBindGroup(pipeline, 0, [{ binding: 0, resource: { buffer: partition.uniform } }]),
      this.#createBindGroup(pipeline, 1, [{ binding: 0, resource: { buffer: partition.buffer } }])
    ];
    partition.bindGroups.set(pipeline, groups);
    return groups;
  }

  #getTextureBindGroup(
    resources: RenderableMeshResources,
    pipeline: SceneGPURenderPipeline,
    texture: SceneGPUTexture
  ): SceneGPUBindGroup {
    const cached = resources.textureBindGroups.get(pipeline);
    if (cached?.texture === texture) return cached.bindGroup;
    const bindGroup = this.#createBindGroup(pipeline, 2, [
      { binding: 0, resource: this.#sampler },
      { binding: 1, resource: texture.createView() }
    ]);
    resources.textureBindGroups.set(pipeline, { bindGroup, texture });
    return bindGroup;
  }

  #createBindGroup(
    pipeline: SceneGPURenderPipeline,
    index: number,
    entries: SceneGPUBindGroupDescriptor['entries']
  ): SceneGPUBindGroup {
    return this.#device.createBindGroup({ layout: pipeline.getBindGroupLayout(index), entries });
  }

  #destroyMeshLayerResources(resources: MeshLayerResources): void {
    this.#destroyGeometry(resources);
    destroyMeshTextureResource(resources.texture);
  }

  #destroyGeometry(resources: MeshLayerResources): void {
    destroyMeshGeometryResources(resources.geometry);
    if (resources.computation) {
      this.#meshStates.delete(resources.computation);
      this.#meshCompiler?.destroy(resources.computation);
    }
  }

  #destroyHeightfieldResources(resources: HeightfieldLayerResources): void {
    this.#heightfieldStates.delete(resources.state);
    destroyMeshGeometryResources(resources.geometry);
    this.#heightfieldCompiler?.destroy(resources.state);
  }

  #retireHeightfield(layer: HTMLElement): void {
    const previous = this.#heightfields.get(layer);
    if (previous) this.#destroyHeightfieldResources(previous);
    this.#heightfields.delete(layer);
  }

  #destroyPrepared(prepared: PreparedGeometry): void {
    if (prepared.kind === 'topology') this.#destroyHeightfieldResources(prepared);
    else if (prepared.kind !== 'refresh') destroyMeshGeometryResources(prepared.geometry);
  }

  #getRenderableResources(layer: HTMLElement): RenderableMeshResources | undefined {
    return this.#layers.get(layer) ?? this.#heightfields.get(layer);
  }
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

function getMeshTexture(resources: RenderableMeshResources | undefined): SceneGPUTexture | undefined {
  return resources && 'texture' in resources ? resources.texture?.texture : undefined;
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
