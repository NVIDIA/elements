// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../../gpu/platform.js';
import { supportsSceneGPUCompute } from '../../gpu/platform.js';
import { writeSharedInstanceBufferRanges } from '../../gpu/shared-instance-buffer.js';
import { multiplyMat4Into, writeMat4ToFloat32 } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { getActivePartitionRecordCount, getMarkerInstanceByteLength } from '../../rendering/instance-partitions.js';
import { pruneLayerResources } from '../../rendering/layer-resources.js';
import { writeFrameNormalTransform } from '../../rendering/lighting.js';
import type * as bindings from '../../rendering/partition-resources.js';
import {
  acquirePartitionedStorage,
  bindStorageGroups,
  DEFAULT_LAYER_UNIFORM_LENGTH,
  destroyPartitionUniformResources,
  writeChangedPartitionUniforms
} from '../../rendering/partition-resources.js';
import { createPickIdWriter, PICK_UNIFORM_OFFSETS } from '../../rendering/picking/uniform-offsets.js';
import {
  createPreparationContext,
  PREPARATION_CHUNK_SIZE,
  runPreparation,
  runPreparationSync
} from '../../rendering/preparation.js';
import { getPickItemCount, type MeshRenderItem } from '../../rendering/render-items.js';
import { startGenerationTask, type GenerationOwner, type GenerationTask } from '../../structures/generation-tasks.js';
import { compileValidatedHeightfield, prepareHeightfield } from '../heightfield/compile.js';
import { refreshHeightfield, uploadHeightfieldRefresh, type HeightfieldRefresh } from '../heightfield/fallback.js';
import {
  HeightfieldGPUCompiler,
  sameHeightfieldSource,
  sameHeightfieldTopology,
  type HeightfieldGPUState
} from '../heightfield/gpu.js';
import { changedRegion, normalRegion } from '../heightfield/publication.js';
import { prepareHeightfieldIndices } from '../heightfield/topology.js';
import { MESH_FLOAT_ATTRIBUTES } from './geometry.js';
import { MeshGPUCompiler, meshGPUIsEligible, sameMeshGPUTopology, type MeshGPUState } from './gpu.js';
import { createMeshPipelines, type MeshPipelines } from './pipelines.js';
import {
  createIdentityMarkerBytes,
  meshSource,
  requiresMeshPreparation,
  retainGeometryUploadRanges,
  sameMeshSources,
  type MeshGeometrySource
} from './preparation.js';
import {
  continueMeshGeometryPreparation,
  prepareMeshGeometry,
  type ProcessedMeshGeometry,
  processMeshGeometry
} from './processing.js';
import type { HeightfieldMeshData, MeshRenderData } from './render-data.js';
import {
  createMeshGeometryResources,
  createMeshTextureResource,
  createMeshWhiteTexture,
  destroyMeshGeometryResources,
  destroyMeshTextureResource,
  meshUploadValues,
  uploadMeshAttribute,
  type MeshGeometryResources,
  type MeshTextureResource
} from './resources.js';
export type MeshRendererDevice = gpu.SceneTextureUploadDevice & {
  readonly queue: Required<Pick<gpu.SceneGPUQueue, 'copyExternalImageToTexture'>>;
};

export interface CPUMeshLayerResources {
  readonly kind: 'cpu';
  readonly geometry: MeshGeometryResources;
  heightfieldSource?: HeightfieldMeshData;
  source: MeshGeometrySource;
  processed: ProcessedMeshGeometry;
}

export type MeshLayerResources = CPUMeshLayerResources | MeshGPUState;

export type RenderableMeshResources = MeshLayerResources | HeightfieldGPUState;

export interface MeshInstanceSource {
  readonly bytes: Uint8Array;
  readonly count: number;
  readonly ranges: readonly { readonly offset: number; readonly size: number }[];
}

type PendingGeometry =
  | { readonly kind: 'mesh'; readonly item: MeshRenderItem }
  | { readonly kind: 'topology' | 'fallback'; source: HeightfieldMeshData };

type PreparedGeometry =
  | CPUMeshLayerResources
  | HeightfieldGPUState
  | (HeightfieldRefresh & { readonly kind: 'refresh' });

interface MeshLayer extends GenerationOwner<PendingGeometry> {
  geometry?: RenderableMeshResources;
  instances?: bindings.PartitionedStorage;
  prepared?: PreparedGeometry;
  texture?: MeshTextureResource;
}

const IDENTITY_INSTANCES: MeshInstanceSource = { bytes: createIdentityMarkerBytes(), count: 1, ranges: [] };
// Cap upload calls when a source vertex maps to scattered triangle corners.
const MAX_INDEXED_FLAT_UPLOAD_RANGES = 64;

/** Deferred mesh-only GPU ownership and draw orchestration. */
export class MeshRenderer {
  readonly #device: MeshRendererDevice;
  #meshCompiler?: MeshGPUCompiler | null;
  readonly #meshStates = new Set<MeshGPUState>();
  readonly #heightfieldCompiler?: HeightfieldGPUCompiler | null;
  readonly #heightfieldStates = new Set<HeightfieldGPUState>();
  readonly #layers = new Map<HTMLElement, MeshLayer>();
  readonly #writePickId = createPickIdWriter();
  readonly #pipelines: MeshPipelines;
  readonly #sampler: gpu.SceneGPUSampler;
  readonly #uniformScratch = new Float32Array(DEFAULT_LAYER_UNIFORM_LENGTH);
  readonly #matrixScratch = new Float64Array(16);
  readonly #whiteTexture: Pick<MeshTextureResource, 'texture' | 'bindGroups'>;
  readonly #onFailure: (error: unknown) => void;
  readonly #requestRender: () => void;

  constructor(
    device: MeshRendererDevice,
    format: string,
    callbacks: {
      readonly sampleCount?: gpu.SceneSampleCount;
      readonly onFailure?: (error: unknown) => void;
      readonly requestRender?: () => void;
    } = {}
  ) {
    this.#device = device;
    this.#onFailure = callbacks.onFailure ?? (() => undefined);
    this.#requestRender = callbacks.requestRender ?? (() => undefined);
    this.#pipelines = createMeshPipelines(device, format, callbacks.sampleCount);
    this.#sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.#whiteTexture = { texture: createMeshWhiteTexture(device) };
    if (supportsSceneGPUCompute(device)) this.#heightfieldCompiler = tryCompile(HeightfieldGPUCompiler, device);
  }

  prepare(item: MeshRenderItem, projection: Matrix4): void {
    let layer = this.#layers.get(item.layer);
    if (!isReadyMesh(item)) {
      if (layer) {
        this.#cancelLayerPreparations(layer);
        this.#retireInstanceResources(layer);
      }
      return;
    }
    if (!layer) {
      layer = {};
      this.#layers.set(item.layer, layer);
    }
    this.#installPrepared(layer, item);
    const geometry = this.#prepareGeometry(layer, item);
    if (geometry === 'absent') return;
    const instances = this.#ensureInstanceResources(layer, item);
    if (instances && geometry === 'drawable') this.#writeUniforms(instances, item, projection);
  }

  #prepareGeometry(layer: MeshLayer, item: MeshRenderItem): 'absent' | 'pending' | 'drawable' {
    const { heightfield, texture } = item.data;
    if (heightfield && this.#heightfieldCompiler)
      return this.#prepareHeightfield(layer, heightfield, this.#heightfieldCompiler) ? 'drawable' : 'pending';
    const drawable = heightfield
      ? this.#prepareHeightfieldFallback(layer, item, heightfield)
      : this.#prepareMesh(layer, item);
    if (!drawable) return 'absent';
    this.#synchronizeTexture(layer, texture);
    return 'drawable';
  }

  #prepareMesh(layer: MeshLayer, item: MeshRenderItem): boolean {
    if (this.#prepareComputedMesh(layer, item)) return true;
    const existing = getMeshResources(layer);
    const retained = canUpdateMesh(existing, item.data.topologyVersion) ? existing : undefined;
    if (retained && sameMeshSources(retained.source, item.data)) {
      layer.pending?.complete();
      return true;
    }
    if (requiresMeshPreparation(item.data)) this.#scheduleMeshPreparation(layer, item, retained);
    else {
      layer.pending?.complete();
      const processed = processMeshGeometry(item.data, retained?.processed);
      if (processed) {
        this.#applyPreparedMesh(layer, item, processed, retained);
        return true;
      }
    }
    return !!existing;
  }

  /** Reports whether the current mesh generation has drawable GPU data installed. */
  readyFor(item: MeshRenderItem): boolean {
    if (!isReadyMesh(item)) return true;
    const resources = this.#layers.get(item.layer)?.geometry;
    return resources !== undefined && matchesGeometrySource(resources, item.data, 'installed');
  }

  #scheduleMeshPreparation(layer: MeshLayer, item: MeshRenderItem, retained: CPUMeshLayerResources | undefined): void {
    const current = layer.pending?.value;
    if (current?.kind === 'mesh' && sameMeshSources(current.item.data, item.data)) return;
    const preparationItem = retainGeometryUploadRanges(item, current?.kind === 'mesh' ? current.item : undefined);
    const task = startGenerationTask(layer, { kind: 'mesh', item: preparationItem });
    const context = createPreparationContext(task.isCurrent);
    const work = prepareMeshGeometry(preparationItem.data, context, retained?.processed);
    this.#observePreparation(task, work, processed => {
      if (processed === null) task.complete();
      else if (processed) this.#applyPreparedMesh(layer, preparationItem, processed, retained, task);
    });
  }

  // eslint-disable-next-line max-params -- @hotpath Pass the retained resources without allocating an update wrapper.
  #applyPreparedMesh(
    layer: MeshLayer,
    item: MeshRenderItem,
    processed: ProcessedMeshGeometry,
    retained: CPUMeshLayerResources | undefined,
    task?: GenerationTask<PendingGeometry>
  ): void {
    const source = meshSource(item);
    if (retained && layer.geometry === retained) {
      this.#uploadChangedBuffers(retained, processed, item);
      if (task && !task.complete()) return;
      retained.processed = processed;
      retained.source = source;
      if (task) this.#requestRender();
      return;
    }
    const resources = this.#allocateCPUMesh({ processed, source });
    if (task) this.#stageGeometry(layer, task, resources);
    else this.#installGeometry(layer, resources);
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
        if (task.complete()) this.#onFailure(error);
      });
  }

  #stageGeometry(layer: MeshLayer, task: GenerationTask<unknown>, prepared: PreparedGeometry): void {
    if (!task.complete()) {
      this.#destroyPrepared(prepared);
      return;
    }
    layer.prepared = prepared;
    this.#requestRender();
  }

  #installPrepared(layer: MeshLayer, item: MeshRenderItem): void {
    const prepared = layer.prepared;
    if (!prepared) return;
    layer.prepared = undefined;
    if (!matchesGeometrySource(prepared, item.data, 'prepared')) return this.#destroyPrepared(prepared);
    if (prepared.kind === 'refresh') return uploadHeightfieldRefresh(this.#device, prepared);
    if (prepared.kind === 'cpu' && prepared.heightfieldSource) prepared.heightfieldSource = item.data.heightfield;
    this.#installGeometry(layer, prepared);
  }

  #cancelLayerPreparations(layer: MeshLayer): void {
    layer.pending?.complete();
    if (layer.prepared) this.#destroyPrepared(layer.prepared);
    layer.prepared = undefined;
  }

  #allocateCPUMesh(
    resource: Pick<CPUMeshLayerResources, 'processed' | 'source' | 'heightfieldSource'>
  ): CPUMeshLayerResources {
    return {
      ...resource,
      kind: 'cpu',
      geometry: createMeshGeometryResources(this.#device, resource.processed)
    };
  }

  #installGeometry(layer: MeshLayer, replacement: RenderableMeshResources): void {
    if (layer.geometry) this.#destroyGeometry(layer.geometry);
    if (replacement.kind === 'heightfield') {
      this.#synchronizeTexture(layer, null);
      this.#heightfieldStates.add(replacement);
    } else if (replacement.kind === 'compute') {
      this.#meshStates.add(replacement);
    }
    layer.geometry = replacement;
  }

  #synchronizeTexture(layer: MeshLayer, texture: ImageBitmap | null): void {
    if ((layer.texture?.source ?? null) === texture) return;
    destroyMeshTextureResource(layer.texture);
    layer.texture = texture ? createMeshTextureResource(this.#device, texture) : undefined;
  }

  encodeCompute(encoder: gpu.SceneGPUCommandEncoder): void {
    this.#heightfieldCompiler?.batch.encode(encoder, this.#heightfieldStates);
    this.#meshCompiler?.batch.encode(encoder, this.#meshStates);
  }

  #prepareComputedMesh(layer: MeshLayer, item: MeshRenderItem): boolean {
    if (this.#meshCompiler === null || !supportsSceneGPUCompute(this.#device)) return false;
    if (!meshGPUIsEligible(item.data, this.#device)) return false;
    const compiler = (this.#meshCompiler ??= tryCompile(MeshGPUCompiler, this.#device));
    if (!compiler) return false;
    layer.pending?.complete();
    const resources = layer.geometry;
    if (resources?.kind === 'compute' && sameMeshGPUTopology(resources, item.data))
      compiler.update(resources, item.data);
    else this.#installGeometry(layer, compiler.create(item.data));
    return true;
  }

  #prepareHeightfield(layer: MeshLayer, source: HeightfieldMeshData, compiler: HeightfieldGPUCompiler): boolean {
    const resources = layer.geometry;
    const retained = resources?.kind === 'heightfield' ? resources : undefined;
    if (retained && sameHeightfieldTopology(retained.source, source)) {
      layer.pending?.complete();
      if (!sameHeightfieldSource(retained.source, source)) compiler.update(retained, source);
      return true;
    }
    if ((source.rows - 1) * (source.columns - 1) > PREPARATION_CHUNK_SIZE) {
      this.#scheduleHeightfieldIndices(layer, source, compiler);
      return retained !== undefined;
    }
    layer.pending?.complete();
    this.#installGeometry(layer, compiler.create(source));
    return true;
  }

  #scheduleHeightfieldIndices(layer: MeshLayer, source: HeightfieldMeshData, compiler: HeightfieldGPUCompiler): void {
    const current = layer.pending?.value;
    if (current?.kind === 'topology' && sameHeightfieldTopology(current.source, source)) {
      current.source = source;
      return;
    }
    const task = startGenerationTask(layer, { kind: 'topology', source } satisfies PendingGeometry);
    const work = prepareHeightfieldIndices(source.rows, source.columns, createPreparationContext(task.isCurrent));
    this.#observePreparation(task, work, indices => {
      if (!indices) return;
      this.#stageGeometry(layer, task, compiler.create(task.value.source, indices));
    });
  }

  #refreshHeightfield(layer: MeshLayer, resources: CPUMeshLayerResources, source: HeightfieldMeshData): void {
    const current = layer.pending?.value;
    if (current?.kind === 'fallback' && sameHeightfieldSource(current.source, source)) return;
    const work = normalRegion(source, changedRegion(resources.heightfieldSource, source));
    const steps = refreshHeightfield(source, resources.processed, work);
    if (work.width * work.height <= PREPARATION_CHUNK_SIZE) {
      layer.pending?.complete();
      runPreparationSync(steps);
      uploadHeightfieldRefresh(this.#device, { resources, source, work });
      return;
    }
    const task = startGenerationTask(layer, { kind: 'fallback', source });
    const preparation = runPreparation(steps, createPreparationContext(task.isCurrent));
    this.#observePreparation(task, preparation, region => {
      if (region) this.#stageGeometry(layer, task, { kind: 'refresh', source, resources, work: region });
    });
  }

  #prepareHeightfieldFallback(layer: MeshLayer, item: MeshRenderItem, source: HeightfieldMeshData): boolean {
    const existing = getMeshResources(layer);
    if (existing?.kind === 'cpu' && existing.heightfieldSource?.heights === source.heights) {
      if (sameHeightfieldSource(existing.heightfieldSource, source)) layer.pending?.complete();
      else this.#refreshHeightfield(layer, existing, source);
      return true;
    }
    if (source.rows * source.columns > PREPARATION_CHUNK_SIZE) {
      this.#scheduleHeightfieldFallback(layer, item, source);
      return existing !== undefined;
    }
    layer.pending?.complete();
    const processed = processMeshGeometry({ ...compileValidatedHeightfield(source), uvs: null });
    if (!processed) return false;
    const resources = this.#allocateCPUMesh({ processed, source: meshSource(item), heightfieldSource: source });
    this.#installGeometry(layer, resources);
    return true;
  }

  #scheduleHeightfieldFallback(layer: MeshLayer, item: MeshRenderItem, source: HeightfieldMeshData): void {
    const current = layer.pending?.value;
    if (current?.kind === 'fallback' && sameHeightfieldSource(current.source, source)) return;
    const geometrySource = meshSource(item);
    const task = startGenerationTask(layer, { kind: 'fallback', source });
    const context = createPreparationContext(task.isCurrent);
    const work = prepareHeightfield(source, context).then(compiled =>
      compiled ? continueMeshGeometryPreparation({ ...compiled, uvs: null }, context) : undefined
    );
    this.#observePreparation(task, work, processed => {
      if (!processed) return;
      const resources = this.#allocateCPUMesh({ processed, source: geometrySource, heightfieldSource: source });
      this.#stageGeometry(layer, task, resources);
    });
  }

  #uploadChangedBuffers(
    resources: CPUMeshLayerResources,
    processed: ProcessedMeshGeometry,
    item: MeshRenderItem
  ): void {
    if (resources.processed === processed) return;
    const maxWrites =
      item.data.indices !== null && item.data.normals === null ? MAX_INDEXED_FLAT_UPLOAD_RANGES : undefined;
    for (const attribute of MESH_FLOAT_ATTRIBUTES) {
      uploadMeshAttribute({
        attribute,
        buffer: resources.geometry[attribute],
        data: item.data,
        device: this.#device,
        generatedRanges: processed.geometryUploadRanges,
        previous: resources.source,
        regenerated: attribute === 'normals' && resources.processed.normals !== processed.normals,
        values: meshUploadValues(processed, attribute),
        maxWrites
      });
    }
  }

  draw(
    pass: gpu.SceneGPUIndexedDrawPass,
    item: MeshRenderItem,
    mode: keyof MeshPipelines['lit'] | { readonly pickId: number; readonly pipeline: gpu.SceneGPURenderPipeline }
  ): void {
    if (!isReadyMesh(item)) return;
    const layer = this.#layers.get(item.layer);
    const resources = layer?.geometry;
    const instances = layer?.instances;
    const count = getPickItemCount(item);
    if (!resources || !instances || count === 0) return;
    const pipeline = typeof mode === 'string' ? this.#pipelines[item.data.shading ?? 'lit'][mode] : mode.pipeline;
    const pickId = typeof mode === 'string' ? undefined : mode.pickId;
    const geometry = resources.geometry;
    const { indices, vertexCount } = geometry;
    pass.setPipeline(pipeline);
    bindMeshGeometry(pass, geometry);
    let textureBindGroup: gpu.SceneGPUBindGroup | undefined;
    instances.partitions.forEach(partition => {
      const recordCount = getActivePartitionRecordCount(count, partition);
      if (recordCount === 0) return;
      if (pickId !== undefined)
        this.#writePickId(
          this.#device.queue,
          partition.uniform,
          PICK_UNIFORM_OFFSETS.mesh,
          pickId + partition.firstRecord
        );
      bindStorageGroups(pass, this.#device, pipeline, partition);
      pass.setBindGroup(2, (textureBindGroup ??= this.#getTextureBindGroup(layer.texture, pipeline)));
      if (indices) pass.drawIndexed(indices.count, recordCount);
      else pass.draw(vertexCount, recordCount);
    });
  }

  prune(liveLayers?: ReadonlySet<HTMLElement>): void {
    pruneLayerResources(this.#layers, this.#retireLayer, liveLayers);
  }

  disconnect(): void {
    this.prune();
    this.#whiteTexture.texture.destroy?.();
  }

  readonly #retireLayer = (layer: MeshLayer): void => {
    if (layer.geometry) this.#destroyGeometry(layer.geometry);
    destroyMeshTextureResource(layer.texture);
    this.#retireInstanceResources(layer);
    this.#cancelLayerPreparations(layer);
  };

  #ensureInstanceResources(layer: MeshLayer, item: MeshRenderItem): bindings.PartitionedStorage | undefined {
    const source = meshInstanceSource(item);
    const existing = layer.instances;
    if (!source || source.count === 0) {
      this.#retireInstanceResources(layer, source);
      return undefined;
    }
    const { bytes, ranges } = source;
    const byteLength = getMarkerInstanceByteLength(source, existing?.instance);
    if (!existing || existing.instance.byteLength !== byteLength || !existing.instance.tryReassign(bytes)) {
      const resources = acquirePartitionedStorage(this.#device, bytes, {
        byteLength,
        onValidationError: this.#onFailure,
        primitiveRecordCount: 1,
        stride: MARKER.stride
      });
      this.#retireInstanceResources(layer);
      layer.instances = resources;
      return resources;
    }
    writeSharedInstanceBufferRanges({ bytes, device: this.#device, lease: existing.instance, ranges });
    return existing;
  }

  #retireInstanceResources(layer: MeshLayer, hidden?: MeshInstanceSource): void {
    if (!layer.instances) return;
    // Hidden layers can reuse storage until the source changes or a publication dirties it.
    if (hidden?.bytes === layer.instances.instance.bytes && !hidden.ranges.length) return;
    destroyPartitionUniformResources(layer.instances);
    layer.instances = undefined;
  }

  #writeUniforms(resources: bindings.PartitionedStorage, item: MeshRenderItem, projection: Matrix4): void {
    const count = getPickItemCount(item);
    const uniforms = this.#uniformScratch;
    writeMat4ToFloat32(uniforms, multiplyMat4Into(projection, item.frameMatrix, this.#matrixScratch));
    writeFrameNormalTransform(uniforms, item.frameMatrix);
    uniforms.set(item.data.color, 32);
    uniforms[35] = item.data.color[3] * (item.opacity ?? 1);
    for (const partition of resources.partitions) {
      if (partition.firstRecord >= count) break;
      writeChangedPartitionUniforms(this.#device, partition, uniforms);
    }
  }

  #getTextureBindGroup(
    resource: MeshTextureResource | undefined,
    pipeline: gpu.SceneGPURenderPipeline
  ): gpu.SceneGPUBindGroup {
    const binding = resource ?? this.#whiteTexture;
    const groups = (binding.bindGroups ??= new WeakMap());
    const cached = groups.get(pipeline);
    if (cached) return cached;
    const bindGroup = this.#device.createBindGroup({
      layout: pipeline.getBindGroupLayout(2),
      entries: [
        { binding: 0, resource: this.#sampler },
        { binding: 1, resource: binding.texture.createView() }
      ]
    });
    groups.set(pipeline, bindGroup);
    return bindGroup;
  }

  #destroyGeometry(resources: RenderableMeshResources): void {
    destroyMeshGeometryResources(resources.geometry);
    if (resources.kind === 'heightfield') {
      this.#heightfieldStates.delete(resources);
      this.#heightfieldCompiler?.destroy(resources);
    } else if (resources.kind === 'compute') {
      this.#meshStates.delete(resources);
      this.#meshCompiler?.destroy(resources);
    }
  }

  #destroyPrepared(prepared: PreparedGeometry): void {
    if (prepared.kind !== 'refresh') this.#destroyGeometry(prepared);
  }
}

/** Compute is optional. A failed pipeline leaves the CPU path available for the device lifetime. */
function tryCompile<T>(
  Compiler: new (device: gpu.SceneGPUComputeDevice) => T,
  device: gpu.SceneGPUComputeDevice
): T | null {
  try {
    return new Compiler(device);
  } catch {
    return null;
  }
}

function getMeshResources(layer: MeshLayer): MeshLayerResources | undefined {
  return layer.geometry?.kind === 'heightfield' ? undefined : layer.geometry;
}

function canUpdateMesh(
  resources: MeshLayerResources | undefined,
  topologyVersion: number
): resources is CPUMeshLayerResources {
  return (
    resources?.kind === 'cpu' && !resources.heightfieldSource && resources.source.topologyVersion === topologyVersion
  );
}

function matchesGeometrySource(
  resources: RenderableMeshResources | PreparedGeometry,
  data: MeshRenderData,
  phase: 'installed' | 'prepared'
): boolean {
  const { heightfield } = data;
  if (resources.kind === 'heightfield' || resources.kind === 'refresh') {
    // Prepared indices remain usable when a newer sample publication has the same topology.
    return (
      heightfield !== undefined &&
      (resources.kind === 'heightfield' && phase === 'prepared'
        ? sameHeightfieldTopology(resources.source, heightfield)
        : sameHeightfieldSource(resources.source, heightfield))
    );
  }
  if (resources.kind === 'cpu' && resources.heightfieldSource)
    return heightfield !== undefined && sameHeightfieldSource(resources.heightfieldSource, heightfield);
  return !heightfield && sameMeshSources(resources.source, data);
}

function meshInstanceSource(item: MeshRenderItem): MeshInstanceSource | undefined {
  if (item.data.identityInstance) return IDENTITY_INSTANCES;
  const source = item.instances;
  if (!source?.ready || !source.bytes?.byteLength) return undefined;
  return { bytes: source.bytes, count: source.count, ranges: source.uploadRanges };
}

function isReadyMesh(item: MeshRenderItem): boolean {
  return item.data.ready && !item.data.geometryError;
}

function bindMeshGeometry(pass: gpu.SceneGPUIndexedDrawPass, geometry: RenderableMeshResources['geometry']): void {
  pass.setVertexBuffer(0, geometry.positions);
  pass.setVertexBuffer(1, geometry.normals);
  pass.setVertexBuffer(2, geometry.uvs);
  pass.setVertexBuffer(3, geometry.colors);
  if (geometry.indices) pass.setIndexBuffer(geometry.indices.buffer, 'uint32');
}
