// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expectTypeOf, it } from 'vitest';

import type { SceneGPUDevice, SceneGPUIndexedDrawPass, SceneGPUDrawPass } from '../../gpu/platform.js';
import type { HeightfieldGPUState } from '../heightfield/gpu.js';
import type { MeshGPUState } from './gpu.js';
import type { ProcessedMeshGeometry } from './processing.js';
import type {
  CPUMeshLayerResources,
  MeshInstanceSource,
  MeshLayerResources,
  MeshRendererDevice,
  RenderableMeshResources
} from './renderer.js';
import type { uploadMeshAttribute } from './resources.js';

type MeshAttributeUploadOptions = Parameters<typeof uploadMeshAttribute>[0];

describe('mesh renderer types', () => {
  it('separates CPU-processed geometry from computed GPU geometry', () => {
    expectTypeOf<CPUMeshLayerResources['processed']>().toEqualTypeOf<ProcessedMeshGeometry>();
    expectTypeOf<'computation'>().not.toExtend<keyof CPUMeshLayerResources>();
    expectTypeOf<Extract<MeshLayerResources, { kind: 'compute' }>>().toEqualTypeOf<MeshGPUState>();
    expectTypeOf<'processed'>().not.toExtend<keyof MeshGPUState>();
    expectTypeOf<CPUMeshLayerResources & MeshGPUState>().toEqualTypeOf<never>();
    expectTypeOf<RenderableMeshResources>().toEqualTypeOf<MeshLayerResources | HeightfieldGPUState>();
  });

  it('extends the scene GPU boundary with required mesh rendering operations', () => {
    expectTypeOf<MeshRendererDevice>().toExtend<SceneGPUDevice>();
    expectTypeOf<SceneGPUIndexedDrawPass>().toExtend<SceneGPUDrawPass>();
    expectTypeOf<MeshRendererDevice['createRenderPipeline']>().toBeFunction();
    expectTypeOf<MeshRendererDevice['queue']['writeTexture']>().toBeFunction();
    expectTypeOf<Parameters<SceneGPUIndexedDrawPass['setIndexBuffer']>[1]>().toEqualTypeOf<'uint32'>();
  });

  it('keeps instance upload ranges in bytes and index data out of attribute uploads', () => {
    expectTypeOf<MeshInstanceSource['bytes']>().toEqualTypeOf<Uint8Array>();
    expectTypeOf<MeshInstanceSource['ranges']>().toEqualTypeOf<
      readonly { readonly offset: number; readonly size: number }[]
    >();
    expectTypeOf<MeshAttributeUploadOptions['values']>().toEqualTypeOf<Float32Array>();
    expectTypeOf<'indices'>().not.toExtend<MeshAttributeUploadOptions['attribute']>();
  });
});
