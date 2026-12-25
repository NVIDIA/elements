// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneMeshGeometry } from '@nvidia-elements/scene/mesh';

import { resolveWriteSize } from '@internals/vite/webgpu/browser';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/scene/define.js';

const [backend = 'gpu', sideText = '128', topology = 'indexed'] =
  new URL(location.href).searchParams.get('profile')?.split('-') ?? [];
const side = Number(sideText);
const readbackEnabled = backend === 'check';
const bufferUsage = { mapRead: 0x01, copySource: 0x04, copyDestination: 0x08, vertex: 0x20, uniform: 0x40 };
const readMapMode = 0x01;

type MeshTiming = {
  publicationToSubmitMs: number;
  publicationToCompletionMs: number;
  uploadedBytes: number;
  allocatedBytes: number;
};

type PendingOperation = {
  resolve: (timing: MeshTiming) => void;
  start: number;
  uploadedBytes: number;
  allocatedBytes: number;
};

type GeometryInput = {
  positions: readonly number[];
  indices?: readonly number[];
  colors?: readonly number[];
  uvs?: readonly number[];
};

let device: GPUDevice | undefined;
let pending: PendingOperation | undefined;
let uploaded = false;
let geometryBuffers: GPUBuffer[] = [];
let allocatedBytes = 0;
let uploadedBytes = 0;
let revision = 0;
let initializationMs = 0;
// eslint-disable-next-line @typescript-eslint/unbound-method -- The wrapper calls the original with the active adapter.
const requestDevice = GPUAdapter.prototype.requestDevice;

// This harness forces the existing fallback externally; production has no benchmark switches.
GPUAdapter.prototype.requestDevice = async function (...args) {
  const requestedDevice = await requestDevice.call(this, ...args);
  device = requestedDevice;
  requestedDevice.addEventListener('uncapturederror', event => console.error(event.error.message));
  if (backend === 'cpu') Object.defineProperty(requestedDevice, 'createComputePipeline', { value: undefined });
  const createBuffer = requestedDevice.createBuffer.bind(requestedDevice);
  requestedDevice.createBuffer = descriptor => {
    const vertex = (descriptor.usage & bufferUsage.vertex) !== 0;
    const buffer = createBuffer({
      ...descriptor,
      usage: descriptor.usage | (readbackEnabled && vertex ? bufferUsage.copySource : 0)
    });
    allocatedBytes += descriptor.size;
    if (vertex) geometryBuffers.push(buffer);
    return buffer;
  };
  const writeBuffer = requestedDevice.queue.writeBuffer.bind(requestedDevice.queue);
  requestedDevice.queue.writeBuffer = (...args) => {
    const [buffer, , data, ...rest] = args;
    if ((buffer.usage & bufferUsage.uniform) === 0) {
      uploaded = true;
      uploadedBytes += resolveWriteSize(data, ...rest);
    }
    return writeBuffer(...args);
  };
  const submit = requestedDevice.queue.submit.bind(requestedDevice.queue);
  requestedDevice.queue.submit = commands => {
    submit(commands);
    if (!pending || !uploaded) return;
    const submitted = performance.now();
    const currentOperation = pending;
    pending = undefined;
    void requestedDevice.queue.onSubmittedWorkDone().then(() =>
      currentOperation.resolve({
        publicationToSubmitMs: submitted - currentOperation.start,
        publicationToCompletionMs: performance.now() - currentOperation.start,
        uploadedBytes: uploadedBytes - currentOperation.uploadedBytes,
        allocatedBytes: allocatedBytes - currentOperation.allocatedBytes
      })
    );
  };
  return requestedDevice;
};

const scene = document.createElement('nve-scene');
scene.setAttribute('aria-label', 'Mesh preprocessing workload');
scene.style.width = '640px';
scene.style.height = '480px';
const camera = document.createElement('nve-scene-camera');
camera.behavior = 'orbit';
camera.target = [0, 0, 0];
camera.distance = 4;
const mesh = document.createElement('nve-scene-mesh');
const indexed = grid(side);
let source: SceneMeshGeometry = indexed;
if (topology === 'nonindexed') {
  const positions = new Float32Array(indexed.indices.length * 3);
  for (const [corner, vertex] of indexed.indices.entries()) {
    positions.set(indexed.positions.subarray(vertex * 3, vertex * 3 + 3), corner * 3);
  }
  source = { positions };
}
const initializationStart = performance.now();
mesh.geometry = source;
await mesh.loadComplete;
scene.append(camera, mesh);
document.body.append(scene);

function grid(size: number) {
  const positions = new Float32Array(size * size * 3);
  const indices = new Uint32Array((size - 1) ** 2 * 6);
  let offset = 0;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const vertex = row * size + column;
      positions[vertex * 3] = (column / (size - 1)) * 2 - 1;
      positions[vertex * 3 + 1] = (row / (size - 1)) * 2 - 1;
      if (row + 1 < size && column + 1 < size) {
        indices.set([vertex, vertex + 1, vertex + size, vertex + 1, vertex + size + 1, vertex + size], offset);
        offset += 6;
      }
    }
  }
  return { positions, indices };
}

async function operation(callback: () => unknown) {
  if (pending) throw new Error('A mesh operation is already pending.');
  uploaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<MeshTiming>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Mesh submission timed out.')), 10_000);
      pending = { resolve, start: performance.now(), uploadedBytes, allocatedBytes };
      Promise.resolve(callback()).catch(reject);
    });
  } finally {
    clearTimeout(timer);
    pending = undefined;
  }
}

function update(fraction = 1) {
  const count = Math.max(1, Math.floor((source.positions.length / 3) * fraction));
  const value = ++revision % 2 ? 0.125 : 0;
  return operation(() => {
    for (let vertex = 0; vertex < count; vertex++) source.positions[vertex * 3 + 2] = value;
    mesh.publishGeometry({ attribute: 'positions', source: source.positions, start: 0, count });
  });
}

async function readGeometry() {
  if (!device) throw new Error('The mesh test device is unavailable.');
  const activeDevice = device;
  const buffers = geometryBuffers.slice(-4);
  const encoder = activeDevice.createCommandEncoder();
  const copies = buffers.map(buffer => {
    const copy = activeDevice.createBuffer({
      size: buffer.size,
      usage: bufferUsage.copyDestination | bufferUsage.mapRead
    });
    encoder.copyBufferToBuffer(buffer, 0, copy, 0, buffer.size);
    return copy;
  });
  activeDevice.queue.submit([encoder.finish()]);
  try {
    return await Promise.all(
      copies.map(async buffer => {
        await buffer.mapAsync(readMapMode);
        return Array.from(new Float32Array(buffer.getMappedRange()));
      })
    );
  } finally {
    copies.forEach(buffer => buffer.destroy());
  }
}

export default {
  ready: scene.ready.then(async () => {
    if (!device) throw new Error('The mesh test device is unavailable.');
    await device.queue.onSubmittedWorkDone();
    initializationMs = performance.now() - initializationStart;
  }),
  pause() {},
  getProfile: () => ({
    backend,
    side,
    topology,
    vertices: source.positions.length / 3,
    triangles: (source.indices?.length ?? source.positions.length / 3) / 3,
    canvas: { width: 640, height: 480, devicePixelRatio: devicePixelRatio },
    allocatedBytes,
    initializationMs
  }),
  getSource: () => ({
    positions: Array.from(source.positions),
    ...(source.indices && { indices: Array.from(source.indices) }),
    ...(source.colors && { colors: Array.from(source.colors) }),
    ...(source.uvs && { uvs: Array.from(source.uvs) }),
    ...(source.normals && { normals: Array.from(source.normals) })
  }),
  update,
  updateColor() {
    return operation(() => {
      const colors = source.colors;
      if (!colors?.length) throw new Error('The mesh fixture has no colors.');
      colors[0] = colors[0] === 1 ? 0.25 : 1;
      mesh.publishGeometry({ attribute: 'colors', source: colors, start: 0, count: 1 });
    });
  },
  async compareGeometry(expected: readonly (readonly number[])[]) {
    const actual = await readGeometry();
    return actual.map((values, attribute) => {
      let maxError = 0;
      let nonfinite = 0;
      const reference = expected[attribute];
      if (reference?.length !== values.length) throw new Error('Mesh geometry attribute lengths differ.');
      for (const [index, value] of values.entries()) {
        if (!Number.isFinite(value)) nonfinite++;
        const expectedValue = reference[index];
        if (expectedValue === undefined) throw new Error('Mesh geometry attribute is missing a reference value.');
        maxError = Math.max(maxError, Math.abs(value - expectedValue));
      }
      return { length: values.length, maxError, nonfinite };
    });
  },
  async setGeometry(value: GeometryInput) {
    geometryBuffers = [];
    source = {
      positions: Float32Array.from(value.positions),
      ...(value.indices ? { indices: Uint32Array.from(value.indices) } : {}),
      ...(value.colors ? { colors: Float32Array.from(value.colors) } : {}),
      ...(value.uvs ? { uvs: Float32Array.from(value.uvs) } : {})
    };
    return operation(() => {
      mesh.geometry = source;
      return mesh.loadComplete;
    });
  },
  async pick() {
    const point = scene.getClientPoint([0, 0, 0]);
    const hit = point && (await scene.pick(point.clientX, point.clientY));
    return hit ? { layer: hit.layer === mesh, kind: hit.target.kind } : null;
  },
  teardown() {
    scene.remove();
  }
};
