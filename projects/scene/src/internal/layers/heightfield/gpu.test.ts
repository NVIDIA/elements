// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import {
  supportsSceneGPUCompute,
  type SceneGPUBuffer,
  type SceneGPUCommandEncoder,
  type SceneGPUDevice
} from '../../gpu/platform.js';
import { destroyMeshGeometryResources } from '../mesh/resources.js';
import { HeightfieldGPUCompiler, HEIGHTFIELD_COMPUTE_SHADER, type HeightfieldGPUState } from './gpu.js';

describe('heightfield GPU compilation', () => {
  it('creates descriptors, uploads sources, tracks pending updates, and destroys resources', () => {
    const gpu = createHeightfieldDevice();
    const compiler = new HeightfieldGPUCompiler(gpu.device);
    const source = createHeightfieldSource();
    const state = compiler.create(source);

    expect(state.geometry.indices?.count).toBe(12);
    expect(state.pending).toBe(6);
    expect(gpu.buffers.map(buffer => buffer.descriptor)).toEqual([
      { size: 96, usage: 160 },
      { size: 48, usage: 24 },
      { size: 72, usage: 160 },
      { size: 72, usage: 160 },
      { size: 48, usage: 32 },
      { size: 24, usage: 136 },
      { size: 24, usage: 136 },
      { size: 48, usage: 72 }
    ]);
    expect(gpu.writes.slice(-3).map(write => write.data.byteLength)).toEqual([24, 24, 48]);

    compiler.update(state, source);
    expect(gpu.writes).toHaveLength(4);
    const updated = { ...source, heights: new Float32Array(source.heights).fill(2) };
    compiler.update(state, updated);
    expect(state.source).toBe(updated);
    expect(state.pending).toBe(6);
    expect(gpu.writes).toHaveLength(7);

    compiler.destroy(state);
    expect(gpu.destroyedBuffers).toHaveLength(3);
    destroyMeshGeometryResources(state.geometry);
    expect(gpu.destroyedBuffers).toHaveLength(8);
    expect(new Set(gpu.destroyedBuffers).size).toBe(8);
  });

  it('writes only selected row spans and computes a clipped one-sample border', () => {
    const gpu = createHeightfieldDevice();
    const compiler = new HeightfieldGPUCompiler(gpu.device);
    const source = {
      ...createHeightfieldSource(),
      rows: 32,
      columns: 32,
      heights: new Float32Array(1024),
      colors: new Uint8Array(4096),
      sampleVersion: 0
    };
    const state = compiler.create(source);
    const dispatchWorkgroups = vi.fn();
    const encoder: SceneGPUCommandEncoder = {
      beginComputePass: () => ({ dispatchWorkgroups, end: vi.fn(), setBindGroup: vi.fn(), setPipeline: vi.fn() }),
      beginRenderPass: () => ({ end: () => undefined }),
      finish: () => ({})
    };
    compiler.batch.encode(encoder, [state]);
    gpu.writes.length = 0;
    const region = { column: 30, row: 5, width: 2, height: 2 };
    compiler.update(state, { ...source, sampleVersion: 1, change: { baseVersion: 0, region } });
    compiler.batch.encode(encoder, [state]);
    expect(
      gpu.writes
        .filter(write => write.buffer === state.heights || write.buffer === state.colors)
        .map(write => [write.offset, write.data.byteLength])
    ).toEqual([
      [760, 8],
      [760, 8],
      [888, 8],
      [888, 8]
    ]);
    const parameters = gpu.writes.at(-1)?.data;
    if (!parameters) throw new Error('Missing compute parameters.');
    expect([...new Uint32Array(parameters.buffer, parameters.byteOffset + 24, 4)]).toEqual([29, 4, 3, 4]);
    expect(dispatchWorkgroups).toHaveBeenLastCalledWith(1, 1);
    expect(gpu.buffers).toHaveLength(8);
    // A consumed or skipped generation requires a complete refresh.
    gpu.writes.length = 0;
    compiler.update(state, { ...source, sampleVersion: 3, change: { baseVersion: 2, region } });
    expect(gpu.writes.map(write => write.data.byteLength)).toEqual([4096, 4096, 48]);
    compiler.batch.encode(encoder, [state]);
    expect(dispatchWorkgroups).toHaveBeenLastCalledWith(4, 4);
  });

  it('leaves no buffers behind when bind-group creation or upload fails', () => {
    for (const failure of ['bind-group', 'write'] as const) {
      const gpu = createHeightfieldDevice(failure);
      const compiler = new HeightfieldGPUCompiler(gpu.device);

      expect(() => compiler.create(createHeightfieldSource())).toThrow('test failure');
      expect(gpu.destroyedBuffers).toHaveLength(8);
    }
  });

  it('releases the index buffer and earlier vertex buffers when index upload fails', () => {
    const gpu = createHeightfieldDevice('write', 1);
    const compiler = new HeightfieldGPUCompiler(gpu.device);

    expect(() => compiler.create(createHeightfieldSource())).toThrow('test failure');
    expect(gpu.buffers).toHaveLength(2);
    expect(gpu.destroyedBuffers).toEqual([gpu.buffers[1]?.resource, gpu.buffers[0]?.resource]);
  });

  it('rolls back buffers when a later allocation fails', () => {
    for (let failBufferAt = 1; failBufferAt <= 5; failBufferAt += 1) {
      const gpu = createHeightfieldDevice('buffer', failBufferAt);
      const compiler = new HeightfieldGPUCompiler(gpu.device);

      expect(() => compiler.create(createHeightfieldSource())).toThrow('test failure');
      expect(gpu.destroyedBuffers).toHaveLength(failBufferAt - 1);
    }
  });

  it('supports heightfields without a color source', () => {
    const gpu = createHeightfieldDevice();
    const compiler = new HeightfieldGPUCompiler(gpu.device);
    const source = { ...createHeightfieldSource(), colors: null };
    const state = compiler.create(source);

    expect(gpu.buffers[6]?.descriptor).toEqual({ size: 4, usage: 136 });
    expect(gpu.writes.slice(-2).map(write => write.data.byteLength)).toEqual([24, 48]);
    expect(state.source.colors).toBeNull();
  });

  it('does not require a compute pass to encode pending states', () => {
    const gpu = createHeightfieldDevice();
    const compiler = new HeightfieldGPUCompiler(gpu.device);
    const state = compiler.create(createHeightfieldSource());
    const encoder: SceneGPUCommandEncoder = {
      beginRenderPass: () => ({ end: () => undefined }),
      finish: () => ({})
    };

    compiler.batch.encode(encoder, [state]);

    expect(state.pending).toBe(6);
  });

  it('skips settled states while encoding pending states in one compute pass', () => {
    const gpu = createHeightfieldDevice();
    const compiler = new HeightfieldGPUCompiler(gpu.device);
    const settled = createState(2, 2);
    settled.pending = 0;
    const pending = createState(2, 2);
    const dispatchWorkgroups = vi.fn();
    const encoder: SceneGPUCommandEncoder = {
      beginComputePass: () => ({
        dispatchWorkgroups,
        end: vi.fn(),
        setBindGroup: vi.fn(),
        setPipeline: vi.fn()
      }),
      beginRenderPass: () => ({ end: () => undefined }),
      finish: () => ({})
    };

    compiler.batch.encode(encoder, [settled, pending]);

    expect(dispatchWorkgroups).toHaveBeenCalledOnce();
    expect(settled.pending).toBe(0);
    expect(pending.pending).toBe(0);
  });

  it('reports devices missing compute support', () => {
    const device: SceneGPUDevice = {
      lost: new Promise(() => undefined),
      queue: { submit: () => undefined, writeBuffer: () => undefined },
      createCommandEncoder: () => ({ beginRenderPass: () => ({ end: () => undefined }), finish: () => ({}) }),
      destroy: () => undefined
    };

    expect(supportsSceneGPUCompute(device)).toBe(false);
  });

  it('should split oversized linear workloads across baseline-safe dispatch dimensions', () => {
    const dispatchWorkgroups = vi.fn();
    const device: SceneGPUDevice = {
      lost: new Promise(() => undefined),
      queue: { submit: () => undefined, writeBuffer: () => undefined },
      createBindGroup: () => ({}),
      createBuffer: () => ({ destroy: () => undefined }),
      createCommandEncoder: () => ({ beginRenderPass: () => ({ end: () => undefined }), finish: () => ({}) }),
      createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createShaderModule: () => ({}),
      destroy: () => undefined
    };
    expect(supportsSceneGPUCompute(device)).toBe(true);
    if (!supportsSceneGPUCompute(device)) throw new TypeError('Expected a heightfield-capable device.');
    const compiler = new HeightfieldGPUCompiler(device);
    const encoder: SceneGPUCommandEncoder = {
      beginComputePass: () => ({
        dispatchWorkgroups,
        end: vi.fn(),
        setBindGroup: vi.fn(),
        setPipeline: vi.fn()
      }),
      beginRenderPass: () => ({ end: () => undefined }),
      finish: () => ({})
    };

    compiler.batch.encode(encoder, [createState(2_048, 2_048)]);

    expect(dispatchWorkgroups).toHaveBeenCalledWith(256, 256);
    expect(HEIGHTFIELD_COMPUTE_SHADER).toContain('@builtin(num_workgroups)');
    expect(HEIGHTFIELD_COMPUTE_SHADER).toContain('@builtin(local_invocation_index)');
  });
});

function createState(rows: number, columns: number): HeightfieldGPUState {
  const buffer: SceneGPUBuffer = { destroy: () => undefined };
  return {
    kind: 'heightfield',
    bindGroup: {},
    colors: buffer,
    geometry: {
      colors: buffer,
      normals: buffer,
      positions: buffer,
      uvs: buffer,
      vertexCount: rows * columns
    },
    heights: buffer,
    parameters: buffer,
    pending: rows * columns,
    source: {
      colors: null,
      columns,
      heights: new Float32Array(rows * columns),
      origin: [0, 0],
      rows,
      spacing: 1
    }
  };
}

function createHeightfieldSource() {
  return {
    colors: new Uint8Array(24),
    columns: 3,
    heights: new Float32Array([0, 1, 2, 3, 4, 5]),
    origin: [0, 0] as [number, number],
    rows: 2,
    spacing: 1
  };
}

function createHeightfieldDevice(failure?: 'bind-group' | 'write' | 'buffer', failAt = 2) {
  const buffers: Array<{ descriptor: { size: number; usage: number }; resource: SceneGPUBuffer }> = [];
  const destroyedBuffers: SceneGPUBuffer[] = [];
  const writes: Array<{ buffer: SceneGPUBuffer; offset: number; data: ArrayBufferView }> = [];
  let bufferCount = 0;
  let writeCount = 0;
  const device = {
    lost: new Promise(() => undefined),
    queue: {
      submit: () => undefined,
      writeBuffer: (buffer, offset, data) => {
        writeCount += 1;
        if (failure === 'write' && writeCount === failAt) throw new Error('test failure');
        writes.push({ buffer, offset, data });
      }
    },
    createBindGroup: () => {
      if (failure === 'bind-group') throw new Error('test failure');
      return {};
    },
    createBuffer: descriptor => {
      bufferCount += 1;
      if (failure === 'buffer' && bufferCount === failAt) throw new Error('test failure');
      const resource: SceneGPUBuffer = { destroy: () => destroyedBuffers.push(resource) };
      buffers.push({ descriptor: descriptor, resource });
      return resource;
    },
    createCommandEncoder: () => ({ beginRenderPass: () => ({ end: () => undefined }), finish: () => ({}) }),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createShaderModule: () => ({}),
    destroy: () => undefined
  } satisfies SceneGPUDevice;
  return { buffers, destroyedBuffers, device, writes };
}
