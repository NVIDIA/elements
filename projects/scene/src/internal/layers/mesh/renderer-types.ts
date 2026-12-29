// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../../gpu/platform.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import type { HeightfieldRefresh } from '../heightfield/fallback.js';
import type { HeightfieldGPUState } from '../heightfield/gpu.js';
import type { MeshGPUState } from './gpu.js';
import type { MeshGeometrySource } from './preparation.js';
import type { ProcessedMeshGeometry } from './processing.js';
import type { HeightfieldMeshData, MeshGeometryAttribute, MeshRenderData } from './render-data.js';
import type { MeshGeometryResources, MeshTextureResource } from './resources.js';

export interface MeshRendererDevice extends gpu.SceneGeometryDevice {
  readonly queue: gpu.SceneGeometryDevice['queue'] &
    Required<Pick<gpu.SceneGPUQueue, 'copyExternalImageToTexture' | 'writeTexture'>>;
  createSampler(descriptor?: gpu.SceneGPUSamplerDescriptor): gpu.SceneGPUSampler;
}

interface MeshLayerBase {
  geometry: MeshGeometryResources;
  heightfieldSource?: HeightfieldMeshData;
  source: MeshGeometrySource;
  texture?: MeshTextureResource;
  readonly textureBindGroups: WeakMap<gpu.SceneGPURenderPipeline, TextureBindGroup>;
}

export interface CPUMeshLayerResources extends MeshLayerBase {
  processed: ProcessedMeshGeometry;
  readonly computation?: never;
}

interface ComputedMeshLayerResources extends MeshLayerBase {
  readonly computation: MeshGPUState;
  readonly processed?: never;
}

export type MeshLayerResources = CPUMeshLayerResources | ComputedMeshLayerResources;

export interface HeightfieldLayerResources {
  readonly geometry: MeshGeometryResources;
  readonly state: HeightfieldGPUState;
  readonly textureBindGroups: WeakMap<gpu.SceneGPURenderPipeline, TextureBindGroup>;
}

export type RenderableMeshResources = MeshLayerResources | HeightfieldLayerResources;

export interface TextureBindGroup {
  readonly bindGroup: gpu.SceneGPUBindGroup;
  readonly texture: gpu.SceneGPUTexture;
}

export interface MeshInstanceSource {
  readonly bytes: Uint8Array;
  readonly count: number;
  readonly ranges: readonly { readonly offset: number; readonly size: number }[];
}

export interface MeshAttributeUploadOptions {
  readonly attribute: Exclude<MeshGeometryAttribute, 'indices'>;
  readonly buffer: gpu.SceneGPUBuffer;
  readonly changed: boolean;
  readonly historyComplete: boolean;
  readonly data: MeshRenderData;
  readonly values: Float32Array;
}

export interface MeshPreparation {
  readonly kind: 'mesh';
  readonly item: MeshRenderItem;
  readonly source: MeshGeometrySource;
}

export interface PreparedMesh<Source = MeshGeometrySource> {
  readonly geometry: MeshGeometryResources;
  readonly processed: ProcessedMeshGeometry;
  readonly source: Source;
}

export type PendingGeometry = MeshPreparation | { readonly kind: 'topology' | 'fallback'; source: HeightfieldMeshData };

export type PreparedGeometry =
  | (HeightfieldRefresh & { readonly kind: 'refresh' })
  | (PreparedMesh & { readonly kind: 'mesh' })
  | (HeightfieldLayerResources & { readonly kind: 'topology' })
  | (PreparedMesh<HeightfieldMeshData> & { readonly kind: 'fallback' });
