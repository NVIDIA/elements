// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, describe, expect, it, vi } from 'vitest';

import { required } from '@internals/testing';
import { getMock } from '../../../../test/mocks.js';
import { restoreScenePlatform } from '../../../../test/platform.js';
import { captureTestMeshGeometry, createGpu, createMeshItem } from '../../../../test/rendering.js';
import { requiredAt } from '../../../../test/values.js';
import { scenePlatform } from '../../gpu/platform.js';
import { composePreciseMat4, identityMat4 } from '../../math/mat4.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import { createPickPipelines } from '../../rendering/picking/pipelines.js';
import { PICK_UNIFORM_OFFSETS } from '../../rendering/picking/uniform-offsets.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import { MarkerBuffer } from '../markers/buffer.js';
import {
  publishLayerInstances,
  setLayerCount,
  setLayerInstances,
  takeMarkerLayerRenderData
} from '../markers/layer-state.js';
import {
  getMeshRenderData,
  publishMeshGeometry,
  replaceMeshGeometry,
  setMeshGeometryProperty,
  takeMeshLayerRenderData
} from './layer-state.js';
import { MeshRenderer } from './renderer.js';

let renderer: MeshRenderer | undefined;
afterEach(() => {
  renderer?.disconnect();
  renderer = undefined;
  restoreScenePlatform();
});

describe('MeshRenderer', () => {
  it.each(['indexed flat', 'explicit normals'])('emits no geometry writes for an empty %s publication', mode => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    replaceMeshGeometry(item.layer, {
      positions,
      ...(mode === 'indexed flat' ? { indices: new Uint32Array([0, 1, 2]) } : { normals: new Float32Array(9) })
    });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const allocations = gpu.buffers.length;
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 0, count: 0 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    expect(writes).not.toHaveBeenCalled();
    expect(gpu.buffers).toHaveLength(allocations);
  });

  it('uploads complete nonindexed positions when another consumer drained an intermediate generation', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    replaceMeshGeometry(item.layer, { positions, normals: new Float32Array(9) });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const allocations = gpu.buffers.length;
    const positionBuffer = gpu.buffers[0];
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    positions[0] = 8;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 0, count: 1 });
    takeMeshLayerRenderData(item.layer);
    positions[3] = 9;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 1, count: 1 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const uploads = writes.mock.calls.filter(([buffer]) => buffer === positionBuffer);
    expect(uploads).toHaveLength(1);
    expect(requiredAt(uploads, 0)[1]).toBe(0);
    expect(requiredAt(uploads, 0)[2]).toEqual(positions);
    expect(gpu.buffers).toHaveLength(allocations);
  });

  it('uploads every default color when removing colors after a pending partial publication', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const colors = new Float32Array(12).fill(0.25);
    replaceMeshGeometry(item.layer, {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array(9),
      colors
    });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const colorBuffer = gpu.buffers[3];
    const allocations = gpu.buffers.length;
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    publishMeshGeometry(item.layer, { attribute: 'colors', source: colors, start: 1, count: 1 });
    setMeshGeometryProperty(item.layer, 'colors', null);
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const uploads = writes.mock.calls.filter(([buffer]) => buffer === colorBuffer);
    expect(uploads).toHaveLength(1);
    expect(requiredAt(uploads, 0)[1]).toBe(0);
    expect(requiredAt(uploads, 0)[2]).toEqual(new Float32Array(12).fill(1));
    expect(gpu.buffers).toHaveLength(allocations);
  });

  it.each([64, 65])('bounds upload calls when one source vertex appears in %s separated corners', count => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = Uint32Array.from({ length: count * 3 }, (_, corner) => corner % 3);
    replaceMeshGeometry(item.layer, { positions, indices });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    const positionBuffer = gpu.buffers[0];
    writes.mockClear();
    positions[2] = 1;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 0, count: 1 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const uploads = writes.mock.calls.filter(([buffer]) => buffer === positionBuffer);
    expect(uploads.map(([, offset, data]) => [offset, data.byteLength])).toEqual(
      count === 65
        ? [[0, 48], ...Array.from({ length: 63 }, (_, index) => [(index + 2) * 36, 12])]
        : Array.from({ length: count }, (_, index) => [index * 36, 12])
    );
    expect(uploads).toHaveLength(64);
    expect(uploads.reduce((bytes, [, , data]) => bytes + data.byteLength, 0)).toBe(
      count * 12 + (count === 65 ? 24 : 0)
    );
    const expectedPositions =
      count === 65 ? new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1]) : new Float32Array([0, 0, 1]);
    expect(requiredAt(uploads, 0)[2]).toEqual(new Uint8Array(expectedPositions.buffer));
  });

  it('retains both edits when a newer publication cancels a pending indexed preparation', async () => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm', { requestRender });
    scenePlatform.yieldForPreparation = async () => undefined;
    const item = createMeshItem();
    const count = 16_386;
    const positions = new Float32Array(count * 3);
    await captureTestMeshGeometry(item.layer, {
      positions,
      indices: Uint32Array.from({ length: count }, (_, index) => index),
      colors: new Float32Array(count * 4).fill(1)
    });
    const original = { ...item, data: takeMeshLayerRenderData(item.layer) };
    renderer.prepare(original, identityMat4());
    await vi.waitFor(() => expect(requestRender).toHaveBeenCalled());
    renderer.prepare(original, identityMat4());
    expect(renderer.readyFor(original)).toBe(true);
    const geometryBuffers = gpu.buffers.slice(0, 4);
    const allocations = gpu.buffers.length;
    const releases: Array<() => void> = [];
    const pausePreparation = () => new Promise<void>(resolve => releases.push(resolve));
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    requestRender.mockClear();
    positions[3] = 2;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 1, count: 1 });
    await vi.waitFor(() => expect(getMeshRenderData(item.layer).positions?.[3]).toBe(2));
    scenePlatform.yieldForPreparation = pausePreparation;
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    positions[300] = 3;
    scenePlatform.yieldForPreparation = async () => undefined;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 100, count: 1 });
    await vi.waitFor(() => expect(getMeshRenderData(item.layer).positions?.[300]).toBe(3));
    scenePlatform.yieldForPreparation = pausePreparation;
    const newest = { ...item, data: takeMeshLayerRenderData(item.layer) };
    renderer.prepare(newest, identityMat4());
    expect(releases).toHaveLength(2);
    expect(writes).not.toHaveBeenCalled();
    scenePlatform.yieldForPreparation = async () => undefined;
    for (const release of releases) release();
    await vi.waitFor(() => expect(renderer?.readyFor(newest)).toBe(true));
    expect(requestRender).toHaveBeenCalledTimes(1);
    expect(
      writes.mock.calls
        .filter(([buffer]) => geometryBuffers.some(candidate => candidate === buffer))
        .map(([buffer, offset, data]) => [
          geometryBuffers.findIndex(candidate => candidate === buffer),
          offset,
          data.byteLength
        ])
    ).toEqual([
      [0, 12, 12],
      [0, 1200, 12],
      [1, 0, 36],
      [1, 1188, 36]
    ]);
    expect(gpu.buffers).toHaveLength(allocations);
    writes.mockClear();
    renderer.prepare(newest, identityMat4());
    expect(writes).not.toHaveBeenCalled();
  });

  it('uploads expanded corner and triangle ranges for indexed flat publications without reallocating buffers', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 9, 9, 9]);
    const colors = new Float32Array(20).fill(1);
    replaceMeshGeometry(item.layer, { positions, colors, indices: new Uint32Array([0, 1, 2, 2, 1, 3]) });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    const allocations = gpu.buffers.length;
    const geometryBuffers = gpu.buffers.slice(0, 4);
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    expect(writes).not.toHaveBeenCalled();
    positions[5] = 2;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 1, count: 1 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    expect(
      writes.mock.calls
        .filter(([buffer]) => geometryBuffers.some(candidate => candidate === buffer))
        .map(([buffer, offset, data]) => [
          geometryBuffers.findIndex(candidate => candidate === buffer),
          offset,
          data.byteLength
        ])
    ).toEqual([
      [0, 12, 12],
      [0, 48, 12],
      [1, 0, 72]
    ]);
    expect(gpu.buffers).toHaveLength(allocations);
    writes.mockClear();
    colors[4] = 0.5;
    publishMeshGeometry(item.layer, { attribute: 'colors', source: colors, start: 1, count: 1 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    expect(
      writes.mock.calls
        .filter(([buffer]) => geometryBuffers.some(candidate => candidate === buffer))
        .map(([buffer, offset, data]) => [
          geometryBuffers.findIndex(candidate => candidate === buffer),
          offset,
          data.byteLength
        ])
    ).toEqual([
      [3, 16, 16],
      [3, 64, 16]
    ]);
    writes.mockClear();
    positions[12] = 7;
    publishMeshGeometry(item.layer, { attribute: 'positions', source: positions, start: 4, count: 1 });
    renderer.prepare({ ...item, data: takeMeshLayerRenderData(item.layer) }, identityMat4());
    expect(writes).not.toHaveBeenCalled();
  });

  it('reuses prepared geometry, uniforms, and bind groups across unchanged draws', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const projection = identityMat4();
    expect(renderer.readyFor(item)).toBe(false);
    renderer.prepare(item, projection);
    expect(renderer.readyFor(item)).toBe(true);
    renderer.draw(gpu.pass, item, false);
    expect(gpu.pass.draw).toHaveBeenCalledWith(3, 1);
    expect(gpu.pass.setVertexBuffer).toHaveBeenCalledTimes(4);
    const allocations = gpu.buffers.length;
    const groups = getMock(gpu.device, 'createBindGroup').mock.calls.length;
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    renderer.prepare(item, projection);
    renderer.draw(gpu.pass, item, false);
    expect(gpu.buffers).toHaveLength(allocations);
    expect(getMock(gpu.device, 'createBindGroup')).toHaveBeenCalledTimes(groups);
    expect(getMock(gpu.device.queue, 'writeBuffer')).not.toHaveBeenCalled();
    renderer.prune(new Set([item.layer]));
    expect(gpu.buffers.every(buffer => buffer.destroy.mock.calls.length === 0)).toBe(true);
    renderer.prune(new Set());
    expect(gpu.buffers.every(buffer => buffer.destroy.mock.calls.length === 1)).toBe(true);
    expect(renderer.readyFor(item)).toBe(false);
  });

  it('clips retained nonindexed instance partitions in color and picking', () => {
    expectRetainedInstancePartitions(false);
  });

  it('clips retained indexed instance partitions in color and picking', () => {
    expectRetainedInstancePartitions(true);
  });

  it('uploads hidden edits when the layer count limit rises from zero', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const source = new MarkerBuffer({ records: [{}, {}] });
    setLayerInstances(item.layer, source);
    publishLayerInstances(item.layer, { start: 0, count: 1 });
    const projection = identityMat4();
    renderer.prepare(takeMeshInstanceItem(item), projection);
    const allocations = gpu.buffers.length;
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    setLayerCount(item.layer, 0);
    renderer.prepare(takeMeshInstanceItem(item), projection);
    setLayerCount(item.layer, 2);
    renderer.prepare(takeMeshInstanceItem(item), projection);
    expect(writes).not.toHaveBeenCalled();
    expect(gpu.buffers).toHaveLength(allocations);

    setLayerCount(item.layer, 0);
    source.at(1).position.x = 7;
    publishLayerInstances(item.layer, { start: 1, count: 1 });
    const hidden = takeMeshInstanceItem(item);
    renderer.prepare(hidden, projection);
    renderer.draw(gpu.pass, hidden, false);
    expect(gpu.pass.draw).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();

    setLayerCount(item.layer, 2);
    const restored = takeMeshInstanceItem(item);
    renderer.prepare(restored, projection);
    renderer.draw(gpu.pass, restored, false);
    expect(gpu.pass.draw).toHaveBeenCalledExactlyOnceWith(3, 2);
    const upload = writes.mock.calls.find(([, , data]) => data instanceof Uint8Array)?.[2];
    expect(upload?.byteLength).toBe(2 * MARKER.stride);
    expect(
      new DataView(
        required(upload, 'Expected upload.').buffer,
        required(upload, 'Expected upload.').byteOffset
      ).getFloat32(MARKER.stride, true)
    ).toBe(7);
  });

  it('loads a new instance capture when an empty layer becomes visible again', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const projection = identityMat4();
    setLayerInstances(item.layer, new MarkerBuffer({ records: [{}] }));
    renderer.prepare(takeMeshInstanceItem(item), projection);

    setLayerCount(item.layer, 0);
    setLayerInstances(item.layer, new MarkerBuffer({ records: [{ position: [7, 0, 0] }] }));
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    renderer.prepare(takeMeshInstanceItem(item), projection);
    expect(writes).not.toHaveBeenCalled();

    setLayerCount(item.layer, 1);
    renderer.prepare(takeMeshInstanceItem(item), projection);
    const upload = writes.mock.calls.find(([, , data]) => data instanceof Uint8Array)?.[2];
    expect(upload?.byteLength).toBe(MARKER.stride);
    expect(
      new DataView(
        required(upload, 'Expected upload.').buffer,
        required(upload, 'Expected upload.').byteOffset
      ).getFloat32(0, true)
    ).toBe(7);
  });

  it('uploads the mesh ID at its uniform offset and uses the matching pick pipeline', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    renderer.prepare(item, identityMat4());
    const pipelines = createPickPipelines(gpu.device).mesh;
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    renderer.drawPick({ item, pass: gpu.pass, pickId: 42, pipelines, transparent: false });
    expect(getMock(gpu.device.queue, 'writeBuffer')).toHaveBeenCalledWith(
      expect.anything(),
      PICK_UNIFORM_OFFSETS.mesh,
      new Uint32Array([42])
    );
    expect(gpu.pass.setPipeline).toHaveBeenCalledWith(pipelines.opaque);
    expect(gpu.pass.draw).toHaveBeenCalledWith(3, 1);
  });

  it('preserves cancellation precision across successive matrix uniform uploads', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    const item = createMeshItem();
    const projection = composePreciseMat4([1_000_000.01, 0, 0], [0, 0, 0, 1]);
    for (const offset of [-1_000_000, -999_999]) {
      getMock(gpu.device.queue, 'writeBuffer').mockClear();
      renderer.prepare({ ...item, frameMatrix: composePreciseMat4([offset, 0, 0], [1, 0, 0, 0]) }, projection);
      const uploads = getMock(gpu.device.queue, 'writeBuffer').mock.calls;
      const uniforms = uploads.find(([, , data]) => data instanceof Float32Array && data.length === 40)?.[2];
      expect(uniforms).toBeInstanceOf(Float32Array);
      if (!(uniforms instanceof Float32Array)) throw new Error('Mesh matrix uniforms were not uploaded.');
      expect(uniforms[12]).toBe(Math.fround(requiredAt(projection, 12) + offset));
      expect(Array.from(uniforms.slice(16, 32))).toEqual([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);
    }
    projection[0] = Number.MAX_VALUE;
    expect(() => renderer?.prepare(item, projection)).toThrow('finite Float32');
  });

  it('releases every candidate buffer when the first geometry upload fails', () => {
    const gpu = createGpu();
    renderer = new MeshRenderer(gpu.device, 'bgra8unorm');
    getMock(gpu.device.queue, 'writeBuffer').mockImplementationOnce(() => {
      throw new Error('upload rejected');
    });
    expect(() => renderer?.prepare(createMeshItem(), identityMat4())).toThrow('upload rejected');
    expect(gpu.buffers.length).toBeGreaterThan(0);
    for (const buffer of gpu.buffers) expect(buffer.destroy).toHaveBeenCalledTimes(1);
  });
});

function takeMeshInstanceItem(item: MeshRenderItem): MeshRenderItem {
  return {
    ...item,
    data: takeMeshLayerRenderData(item.layer),
    instances: takeMarkerLayerRenderData(item.layer)
  };
}

function expectRetainedInstancePartitions(indexed: boolean): void {
  const gpu = createGpu();
  const device = {
    ...gpu.device,
    limits: { maxStorageBufferBindingSize: 2 * MARKER.stride, maxBufferSize: 4096 }
  };
  const mesh = new MeshRenderer(device, 'bgra8unorm');
  renderer = mesh;
  const item = createMeshItem();
  if (indexed) setMeshGeometryProperty(item.layer, 'indices', new Uint32Array([0, 1, 2]));
  const source = new MarkerBuffer({ records: [{}, {}, {}, {}, { color: [1, 1, 1, 0.5] }] });
  setLayerInstances(item.layer, source);
  publishLayerInstances(item.layer, { start: 0, count: 1 });
  const projection = identityMat4();
  mesh.prepare(takeMeshInstanceItem(item), projection);
  const allocations = gpu.buffers.length;
  const writes = getMock(device.queue, 'writeBuffer');
  const draws = indexed ? gpu.pass.drawIndexed : gpu.pass.draw;
  const pipelines = createPickPipelines(device).mesh;
  const ids: number[] = [];
  for (const [count, expected, pickIds] of [
    [
      3,
      [
        [3, 2],
        [3, 1]
      ],
      [42, 44]
    ],
    [1, [[3, 1]], [42]]
  ] as const) {
    publishLayerInstances(item.layer, { ranges: [], activeCount: count });
    const shrunk = takeMeshInstanceItem(item);
    writes.mockClear();
    mesh.prepare(shrunk, projection);
    expect(gpu.buffers).toHaveLength(allocations);
    expect(writes).not.toHaveBeenCalled();
    for (const transparent of [false, true]) {
      draws.mockClear();
      mesh.draw(gpu.pass, shrunk, transparent);
      expect(draws.mock.calls).toEqual(expected);
    }
    draws.mockClear();
    writes.mockImplementation((_, offset, data) => {
      if (offset === PICK_UNIFORM_OFFSETS.mesh && data instanceof Uint32Array) ids.push(requiredAt(data, 0));
    });
    mesh.drawPick({ item: shrunk, pass: gpu.pass, pickId: 42, pipelines, transparent: false });
    writes.mockReset();
    expect(draws.mock.calls).toEqual(expected);
    expect(ids.splice(0)).toEqual(pickIds);
  }

  source.at(4).position.x = 7;
  publishLayerInstances(item.layer, { ranges: [], activeCount: 5 });
  const regrown = takeMeshInstanceItem(item);
  mesh.prepare(regrown, projection);
  expect(gpu.buffers).toHaveLength(allocations);
  expect(writes.mock.calls.map(([, offset, data]) => [offset, data.byteLength])).toEqual([
    [MARKER.stride, MARKER.stride],
    [0, 2 * MARKER.stride],
    [0, MARKER.stride]
  ]);
  const restoredTail = requiredAt(writes.mock.calls, 2)[2];
  expect(new DataView(restoredTail.buffer, restoredTail.byteOffset).getFloat32(0, true)).toBe(7);
  draws.mockClear();
  mesh.draw(gpu.pass, regrown, true);
  expect(draws.mock.calls).toEqual([
    [3, 2],
    [3, 2],
    [3, 1]
  ]);

  writes.mockClear();
  const movedProjection = composePreciseMat4([1, 0, 0], [0, 0, 0, 1]);
  setLayerCount(item.layer, 3);
  mesh.prepare(takeMeshInstanceItem(item), movedProjection);
  expect(writes).toHaveBeenCalledTimes(2);
  expect(writes.mock.calls.every(([, , data]) => data instanceof Float32Array)).toBe(true);

  writes.mockClear();
  setLayerCount(item.layer, 5);
  mesh.prepare(takeMeshInstanceItem(item), movedProjection);
  expect(writes).toHaveBeenCalledExactlyOnceWith(expect.anything(), 0, expect.any(Float32Array));
  expect(gpu.buffers).toHaveLength(allocations);
}
