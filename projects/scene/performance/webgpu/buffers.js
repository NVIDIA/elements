// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer } from '../../dist/cubes/index.js';
import { LINE_VERTEX, MARKER, MarkerBuffer, POINT, TRIANGLE_VERTEX } from '../../dist/index.js';
import { LineVertexBuffer } from '../../dist/lines/index.js';
import { PointBuffer } from '../../dist/points/index.js';
import { TriangleVertexBuffer } from '../../dist/triangles/index.js';

export const MESH_GRID_SIZE = 128;

export function createMeshGeometry(alpha) {
  return {
    colors: new Float32Array([1, 1, 1, alpha, 1, 1, 1, alpha, 1, 1, 1, alpha]),
    positions: new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]),
    uvs: new Float32Array([0, 0, 1, 0, 0.5, 1])
  };
}

export function createMeshGridGeometry(alpha) {
  const vertexCount = MESH_GRID_SIZE * MESH_GRID_SIZE;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const colors = new Float32Array(vertexCount * 4);
  const indices = new Uint32Array((MESH_GRID_SIZE - 1) ** 2 * 6);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const column = vertex % MESH_GRID_SIZE;
    const row = Math.floor(vertex / MESH_GRID_SIZE);
    positions.set([column / 16 - 4, row / 16 - 4, 0], vertex * 3);
    uvs.set([column / (MESH_GRID_SIZE - 1), row / (MESH_GRID_SIZE - 1)], vertex * 2);
    colors.set([1, 1, 1, alpha], vertex * 4);
  }
  for (let cell = 0; cell < (MESH_GRID_SIZE - 1) ** 2; cell += 1) {
    const row = Math.floor(cell / (MESH_GRID_SIZE - 1));
    const column = cell % (MESH_GRID_SIZE - 1);
    const topLeft = row * MESH_GRID_SIZE + column;
    const bottomLeft = topLeft + MESH_GRID_SIZE;
    indices.set([topLeft, topLeft + 1, bottomLeft, topLeft + 1, bottomLeft + 1, bottomLeft], cell * 6);
  }
  return { colors, indices, positions, uvs };
}

export function createPointBuffer(count, alpha, seed) {
  const source = new PointBuffer({ capacity: count });
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let state = seed >>> 0;
  for (let index = 0; index < count; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const x = ((state & 0xffff) / 0xffff - 0.5) * 48;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const y = ((state & 0xffff) / 0xffff - 0.5) * 28;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const z = ((state & 0xffff) / 0xffff - 0.5) * 10;
    const offset = index * POINT.stride;
    view.setFloat32(offset, x, true);
    view.setFloat32(offset + 4, y, true);
    view.setFloat32(offset + 8, z, true);
    bytes.set([118, 185, 0, alpha], offset + POINT.fields.color.offset);
  }
  source.setCount(count);
  return source;
}

export function createVersionedPointBuffer(count) {
  const source = new PointBuffer({ capacity: count });
  const generated = createPointBuffer(count, 255, 0x12345678);
  const bytes = generated.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < count; index += 1) {
    const offset = index * POINT.stride;
    source.set(index, {
      color: [118 / 255, 185 / 255, 0, 1],
      position: [view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)]
    });
  }
  return source;
}

export function createCubeBuffer(count, alpha) {
  return fillMarkerBuffer(new CubeBuffer({ capacity: count }), count, alpha);
}

export function createGenericMarkerBuffer(count, alpha) {
  return fillMarkerBuffer(new MarkerBuffer({ capacity: count }), count, alpha);
}

function fillMarkerBuffer(source, count, alpha) {
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < count; index += 1) {
    const offset = index * MARKER.stride;
    const angle = index * 0.017;
    view.setFloat32(offset, Math.cos(angle) * (8 + (index % 100) * 0.14), true);
    view.setFloat32(offset + 4, Math.sin(angle) * (8 + (index % 100) * 0.14), true);
    view.setFloat32(offset + 8, ((index % 31) - 15) * 0.12, true);
    view.setFloat32(offset + MARKER.fields.orientation.offset + 12, 1, true);
    view.setFloat32(offset + MARKER.fields.scale.offset, 0.08, true);
    view.setFloat32(offset + MARKER.fields.scale.offset + 4, 0.08, true);
    view.setFloat32(offset + MARKER.fields.scale.offset + 8, 0.08, true);
    bytes.set([90, 150, 255, alpha], offset + MARKER.fields.color.offset);
  }
  source.setCount(count);
  return source;
}

export function setMarkerAlpha(source, alpha) {
  const bytes = source.mutableBytes;
  for (let index = 0; index < source.count; index += 1) {
    bytes[index * MARKER.stride + MARKER.fields.color.offset + 3] = alpha;
  }
}

export function createTriangleVertexBuffer(count, alpha) {
  const source = new TriangleVertexBuffer({ capacity: count });
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < count; index += 1) {
    const triangle = Math.floor(index / 3);
    const vertex = index % 3;
    const x = (triangle % 100) * 0.45 - 22.5;
    const y = Math.floor(triangle / 100) * 0.45 - 22.5;
    const offset = index * TRIANGLE_VERTEX.stride;
    view.setFloat32(offset, x + (vertex === 1 ? 0.35 : 0), true);
    view.setFloat32(offset + 4, y + (vertex === 2 ? 0.35 : 0), true);
    view.setFloat32(offset + 8, -5, true);
    bytes.set([255, 140, 40, alpha], offset + TRIANGLE_VERTEX.fields.color.offset);
  }
  source.setCount(count);
  return source;
}

export function createLineVertexBuffer(count, alpha) {
  const source = new LineVertexBuffer({ capacity: count });
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < count; index += 1) {
    const offset = index * LINE_VERTEX.stride;
    const pair = Math.floor(index / 2);
    view.setFloat32(offset, (index % 2 === 0 ? -1 : 1) * 24, true);
    view.setFloat32(offset + 4, (pair / (count / 2) - 0.5) * 28, true);
    view.setFloat32(offset + 8, 5, true);
    bytes.set([255, 255, 255, alpha], offset + LINE_VERTEX.fields.color.offset);
    view.setFloat32(offset + LINE_VERTEX.fields.normal.offset + 8, 1, true);
    view.setFloat32(offset + LINE_VERTEX.fields.width.offset, 1, true);
  }
  source.setCount(count);
  return source;
}
