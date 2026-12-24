// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type {
  SceneGPUBindGroup,
  SceneGPUBindGroupDescriptor,
  SceneGPUBuffer,
  SceneGPUBufferDescriptor,
  SceneGPUDevice,
  SceneGPUQueue,
  SceneGPURenderPipelineDescriptor,
  SceneGPURenderPipeline,
  SceneGPUSampler,
  SceneGPUSamplerDescriptor,
  SceneGPUShaderModule,
  SceneGPUShaderModuleDescriptor,
  SceneGPUTexture,
  SceneGPUTextureDescriptor
} from '../../gpu/platform.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import type { HeightfieldRefresh } from '../heightfield/fallback.js';
import type { HeightfieldGPUState } from '../heightfield/gpu.js';
import type { MeshGPUState } from './gpu.js';
import type { MeshGeometrySource } from './preparation.js';
import type { ProcessedMeshGeometry } from './processing.js';
import type { HeightfieldMeshData, MeshGeometryAttribute, MeshRenderData } from './render-data.js';
import type { MeshGeometryResources, MeshTextureResource } from './resources.js';

export interface MeshRendererDevice extends SceneGPUDevice {
  readonly queue: SceneGPUQueue & {
    copyExternalImageToTexture(
      source: { source: ImageBitmap },
      destination: { texture: SceneGPUTexture },
      copySize: { width: number; height: number }
    ): void;
    writeBuffer(buffer: SceneGPUBuffer, offset: number, data: ArrayBufferView): void;
    writeTexture(
      destination: { texture: SceneGPUTexture },
      data: ArrayBufferView,
      layout: { bytesPerRow: number },
      size: { width: number; height: number }
    ): void;
  };
  createBindGroup(descriptor: SceneGPUBindGroupDescriptor): SceneGPUBindGroup;
  createBuffer(descriptor: SceneGPUBufferDescriptor): SceneGPUBuffer;
  createRenderPipeline(descriptor: SceneGPURenderPipelineDescriptor): SceneGPURenderPipeline;
  createSampler(descriptor?: SceneGPUSamplerDescriptor): SceneGPUSampler;
  createShaderModule(descriptor: SceneGPUShaderModuleDescriptor): SceneGPUShaderModule;
  createTexture(descriptor: SceneGPUTextureDescriptor): SceneGPUTexture;
}

interface MeshLayerBase {
  geometry: MeshGeometryResources;
  heightfieldSource?: HeightfieldMeshData;
  source: MeshGeometrySource;
  texture?: MeshTextureResource;
  readonly textureBindGroups: WeakMap<SceneGPURenderPipeline, TextureBindGroup>;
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
  readonly textureBindGroups: WeakMap<SceneGPURenderPipeline, TextureBindGroup>;
}

export type RenderableMeshResources = MeshLayerResources | HeightfieldLayerResources;

export interface TextureBindGroup {
  readonly bindGroup: SceneGPUBindGroup;
  readonly texture: SceneGPUTexture;
}

export interface MeshInstanceSource {
  readonly bytes: Uint8Array;
  readonly count: number;
  readonly ranges: readonly { readonly offset: number; readonly size: number }[];
}

export interface MeshAttributeUploadOptions {
  readonly attribute: Exclude<MeshGeometryAttribute, 'indices'>;
  readonly buffer: SceneGPUBuffer;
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

export interface PreparedMesh {
  readonly geometry: MeshGeometryResources;
  readonly processed: ProcessedMeshGeometry;
  readonly source: MeshGeometrySource;
}

export type PendingGeometry = MeshPreparation | { readonly kind: 'topology' | 'fallback'; source: HeightfieldMeshData };

export type PreparedGeometry =
  | (HeightfieldRefresh & { readonly kind: 'refresh' })
  | (PreparedMesh & { readonly kind: 'mesh' })
  | (HeightfieldLayerResources & { readonly kind: 'topology' })
  | {
      readonly kind: 'fallback';
      readonly geometry: MeshGeometryResources;
      readonly processed: ProcessedMeshGeometry;
      readonly source: HeightfieldMeshData;
    };
