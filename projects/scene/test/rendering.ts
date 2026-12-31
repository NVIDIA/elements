// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { vi, type Mock } from 'vitest';

import type {
  SceneGPUBufferDescriptor,
  SceneGPUDeviceLostInfo,
  SceneGPUShaderModuleDescriptor,
  SceneGPURenderPipelineDescriptor,
  SceneGPUTextureDescriptor
} from '../src/internal/gpu/platform.js';
import { LabelBuffer } from '../src/internal/layers/labels/buffer.js';
import { registerLabelLayer, labelLayers } from '../src/internal/layers/labels/layer-state.js';
import { LineVertexBuffer } from '../src/internal/layers/lines/buffer.js';
import type { LineTopology } from '../src/internal/layers/lines/data.js';
import { MarkerBuffer } from '../src/internal/layers/markers/buffer.js';
import { markerLayers } from '../src/internal/layers/markers/layer-state.js';
import { prepareMeshGeometryCapture } from '../src/internal/layers/mesh/capture.js';
import { MESH_GEOMETRY_ATTRIBUTES } from '../src/internal/layers/mesh/geometry.js';
import { meshLayers } from '../src/internal/layers/mesh/layer-state.js';
import type { MeshRenderData } from '../src/internal/layers/mesh/render-data.js';
import type { MeshRendererDevice } from '../src/internal/layers/mesh/renderer.js';
import { registerStreamingLayer, streamingLayers } from '../src/internal/layers/streaming/layer-state.js';
import { identityMat4 } from '../src/internal/math/mat4.js';
import { LINE_VERTEX } from '../src/internal/records/layouts/built-ins.js';
import type { GeometryDevice } from '../src/internal/rendering/geometry-renderer.js';
import { createPreparationContext } from '../src/internal/rendering/preparation.js';
import type {
  LabelRenderItem,
  LineRenderItem,
  MarkerRenderItem,
  MeshRenderItem
} from '../src/internal/rendering/render-items.js';

interface TestGpu {
  readonly buffers: Array<{ destroy: Mock; size: number }>;
  readonly device: MeshRendererDevice & GeometryDevice;
  readonly mapped: Uint8Array;
  readonly pass: {
    draw: Mock;
    drawIndexed: Mock;
    end: Mock;
    setBindGroup: Mock;
    setIndexBuffer: Mock;
    setPipeline: Mock;
    setVertexBuffer: Mock;
    setScissorRect: Mock;
  };
  readonly textures: Array<{ destroy: Mock }>;
}

export function meshUploadRanges(data: MeshRenderData) {
  return MESH_GEOMETRY_ATTRIBUTES.flatMap(
    attribute => data.geometryUploads[attribute]?.ranges.map(range => ({ ...range, attribute })) ?? []
  );
}

export function createGpu(): TestGpu {
  const buffers: Array<{ destroy: Mock; size: number }> = [];
  const textures: Array<{ destroy: Mock }> = [];
  const mapped = new Uint8Array(512);
  const pass = {
    draw: vi.fn(),
    drawIndexed: vi.fn(),
    end: vi.fn(),
    setBindGroup: vi.fn(),
    setIndexBuffer: vi.fn(),
    setPipeline: vi.fn(),
    setVertexBuffer: vi.fn(),
    setScissorRect: vi.fn()
  };
  const device = {
    lost: new Promise<SceneGPUDeviceLostInfo>(() => {}),
    queue: { submit: vi.fn(), writeBuffer: vi.fn(), writeTexture: vi.fn(), copyExternalImageToTexture: vi.fn() },
    createBuffer: vi.fn((descriptor: SceneGPUBufferDescriptor) => {
      const buffer = {
        destroy: vi.fn(),
        size: descriptor.size,
        mapAsync: async () => {},
        getMappedRange: () => mapped.buffer,
        unmap: vi.fn()
      };
      buffers.push(buffer);
      return buffer;
    }),
    createTexture: vi.fn((_descriptor: SceneGPUTextureDescriptor) => {
      const texture = { destroy: vi.fn(), createView: () => ({}) };
      textures.push(texture);
      return texture;
    }),
    createBindGroup: vi.fn(() => ({})),
    createSampler: vi.fn(() => ({})),
    createShaderModule: vi.fn((_descriptor: SceneGPUShaderModuleDescriptor) => ({})),
    createRenderPipeline: vi.fn((_descriptor: SceneGPURenderPipelineDescriptor) => ({
      getBindGroupLayout: () => ({})
    })),
    createCommandEncoder: () => ({ beginRenderPass: () => pass, copyTextureToBuffer: vi.fn(), finish: () => ({}) }),
    destroy: vi.fn(),
    pushErrorScope: vi.fn(),
    popErrorScope: async () => null
  } satisfies MeshRendererDevice & GeometryDevice;
  return { buffers, device, mapped, pass, textures };
}

export function createMeshItem(): MeshRenderItem {
  const layer = document.createElement('div');
  markerLayers.register(layer, 'cube');
  meshLayers.register(layer);
  meshLayers.replaceGeometry(layer, {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1])
  });
  return {
    data: meshLayers.read(layer),
    frameMatrix: identityMat4(),
    instances: undefined,
    interactive: true,
    layer,
    type: 'mesh'
  };
}

export function createMarkerItem(count = 1): MarkerRenderItem {
  const layer = document.createElement('div');
  markerLayers.register(layer, 'cube');
  markerLayers.setSource(layer, new MarkerBuffer({ records: Array.from({ length: count }, () => ({})) }));
  return {
    data: markerLayers.take(layer),
    frameMatrix: identityMat4(),
    interactive: true,
    layer,
    type: 'marker'
  };
}

export function createLineItem(count: number, topology: LineTopology = 'strip'): LineRenderItem {
  const layer = document.createElement('div');
  registerStreamingLayer(layer, { kind: 'line', layout: LINE_VERTEX, topology });
  const source = new LineVertexBuffer({
    records: Array.from({ length: count }, (_, index) => ({ position: [index, 0, 0] as const }))
  });
  streamingLayers.setSource(layer, source);
  return {
    data: streamingLayers.take(layer),
    frameMatrix: identityMat4(),
    interactive: true,
    layer,
    topology,
    type: 'line',
    widthUnit: 'pixel'
  };
}

export function createLabelItem(text = 'robot'): LabelRenderItem {
  const layer = document.createElement('div');
  registerLabelLayer(layer);
  labelLayers.setSource(layer, new LabelBuffer({ records: [{ text }] }));
  return {
    data: labelLayers.take(layer),
    frameMatrix: identityMat4(),
    interactive: true,
    layer,
    scaleUnit: 'pixel',
    type: 'label'
  };
}

/** Creates complete geometry for renderer tests through the bounded capture path. */
export async function captureTestMeshGeometry(layer: HTMLElement, input: unknown): Promise<void> {
  const captured = await prepareMeshGeometryCapture(
    input,
    createPreparationContext(() => true)
  );
  if (!captured) throw new Error('Expected a completed test geometry capture.');
  meshLayers.applyCapturedGeometry(layer, captured);
}
