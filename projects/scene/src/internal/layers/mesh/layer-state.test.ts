// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, describe, expect, it, vi } from 'vitest';

import { restoreScenePlatform } from '../../../../test/platform.js';
import { captureTestMeshGeometry } from '../../../../test/rendering.js';
import { requiredAt } from '../../../../test/values.js';
import { scenePlatform } from '../../gpu/platform.js';
import { PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import { markerLayers } from '../markers/layer-state.js';
import { meshLayers } from './layer-state.js';

function layer(): HTMLElement {
  const element = document.createElement('div');
  markerLayers.register(element, 'cube');
  meshLayers.register(element);
  return element;
}
afterEach(() => {
  restoreScenePlatform();
  vi.restoreAllMocks();
});

describe('mesh layer state', () => {
  it('commits pending color summaries, index topology, and empty publications with their bytes', async () => {
    scenePlatform.yieldForPreparation = async () => undefined;
    const mesh = layer();
    const count = PREPARATION_CHUNK_SIZE;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 4).fill(1);
    const indices = new Uint32Array(count * 3);
    await captureTestMeshGeometry(mesh, { positions, colors, indices });
    const before = meshLayers.take(mesh);
    colors[3] = 0.5;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 0, count: 1 });
    colors[7] = 0;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 1, count: 1 });
    colors[3] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 0, count: 1 });
    indices[0] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices, count: 1 });
    meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices, count: 0 });
    expect(meshLayers.read(mesh).transparent).toBe(false);
    await vi.waitFor(() => {
      const data = meshLayers.read(mesh);
      expect(data.colors?.[7]).toBe(0);
      expect(data.indices?.[0]).toBe(1);
    });
    const after = meshLayers.read(mesh);
    expect(after.colors?.[3]).toBe(1);
    expect(after.transparent).toBe(true);
    expect(before.colors?.[7]).toBe(1);
    expect(before.indices?.[0]).toBe(0);
    expect(after.geometryVersions.colors).toBe(before.geometryVersions.colors + 3);
    expect(after.geometryVersions.indices).toBe(before.geometryVersions.indices + 2);
    expect(after.topologyVersion).toBe(before.topologyVersion + 2);
    expect(after.version).toBe(before.version + 5);
  });

  it('retains ready geometry and reports a local error if deferred copying fails', async () => {
    const mesh = layer();
    const positions = new Float32Array(Math.ceil((PREPARATION_CHUNK_SIZE * 2) / 9) * 9);
    await captureTestMeshGeometry(mesh, { positions });
    const before = meshLayers.read(mesh);
    const diagnostic = vi.fn();
    mesh.addEventListener('nve-scene-error', diagnostic);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    scenePlatform.yieldForPreparation = async () => {
      throw new Error('Preparation failed.');
    };
    positions[0] = 4;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    await vi.waitFor(() => expect(diagnostic).toHaveBeenCalledOnce());
    expect(meshLayers.read(mesh).positions).toBe(before.positions);
    expect(meshLayers.read(mesh).ready).toBe(true);
    scenePlatform.yieldForPreparation = async () => undefined;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    await vi.waitFor(() => expect(meshLayers.read(mesh).positions?.[0]).toBe(4));
    scenePlatform.yieldForPreparation = async () => {
      throw new Error('Preparation failed again.');
    };
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    await vi.waitFor(() => expect(diagnostic).toHaveBeenCalledTimes(2));
  });

  it('copies large shared snapshots in bounded tasks while retaining the ready generation', async () => {
    const mesh = layer();
    const positions = new Float32Array(Math.ceil((PREPARATION_CHUNK_SIZE * 3) / 9) * 9);
    await captureTestMeshGeometry(mesh, { positions });
    const before = meshLayers.take(mesh);
    let resume: (() => void) | undefined;
    scenePlatform.yieldForPreparation = () =>
      new Promise(resolve => {
        resume = resolve;
      });
    const writes = vi.spyOn(Float32Array.prototype, 'set');
    const copies = vi.spyOn(Float32Array.prototype, 'slice');
    positions[0] = 1;
    expect(meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 0, count: 1 })).toBe(
      'pending'
    );
    positions[3] = 2;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 1, count: 1 });
    const last = positions.length / 3 - 1;
    positions[last * 3] = 3;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: last, count: 1 });
    positions[0] = 99;
    positions[3] = NaN;
    expect(() =>
      meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 1, count: 1 })
    ).toThrow();
    expect(meshLayers.read(mesh).positions).toBe(before.positions);
    expect(meshLayers.read(mesh).geometryVersions).toEqual(before.geometryVersions);
    scenePlatform.yieldForPreparation = async () => undefined;
    resume?.();
    await vi.waitFor(() => expect(meshLayers.read(mesh).positions).not.toBe(before.positions));
    const sizes = writes.mock.calls.map(([values]) => values.length);
    expect(copies).not.toHaveBeenCalled();
    expect(Math.max(...sizes)).toBeLessThanOrEqual(PREPARATION_CHUNK_SIZE);
    const after = meshLayers.take(mesh);
    expect(after.positions?.[0]).toBe(1);
    expect(after.positions?.[3]).toBe(2);
    expect(after.positions?.[last * 3]).toBe(3);
    expect(before.positions).toEqual(new Float32Array(positions.length));
    expect(after.geometryVersions.positions).toBe(before.geometryVersions.positions + 3);
    expect(after.geometryUploadRanges).toEqual([
      { attribute: 'positions', offset: 0, size: 24 },
      { attribute: 'positions', offset: last * 12, size: 12 }
    ]);
  });

  it('cancels obsolete large copies when complete geometry replaces the pending generation', async () => {
    const mesh = layer();
    const positions = new Float32Array(Math.ceil((PREPARATION_CHUNK_SIZE * 2) / 9) * 9);
    await captureTestMeshGeometry(mesh, { positions });
    meshLayers.read(mesh);
    let resume: (() => void) | undefined;
    scenePlatform.yieldForPreparation = () =>
      new Promise(resolve => {
        resume = resolve;
      });
    positions[0] = 4;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    meshLayers.replaceGeometry(mesh, { positions: new Float32Array(9).fill(2) });
    const replacement = meshLayers.read(mesh);
    scenePlatform.yieldForPreparation = async () => undefined;
    resume?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(meshLayers.read(mesh).positions).toBe(replacement.positions);
    expect(meshLayers.read(mesh).positions?.[0]).toBe(2);
  });

  it('discards a pending large copy before clearing its attribute', async () => {
    const mesh = layer();
    const positions = new Float32Array(36_000);
    await captureTestMeshGeometry(mesh, { positions });
    meshLayers.read(mesh);
    let resume: (() => void) | undefined;
    scenePlatform.yieldForPreparation = () =>
      new Promise<void>(resolve => {
        resume = resolve;
      });
    positions[0] = 5;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    const writes = vi.spyOn(Float32Array.prototype, 'set');
    meshLayers.setGeometryProperty(mesh, 'positions', null);
    expect(writes).not.toHaveBeenCalled();
    expect(meshLayers.read(mesh).positions).toBeNull();
    resume?.();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(meshLayers.read(mesh).positions).toBeNull();
  });

  it('rejects a large synchronous attribute assignment without flushing pending geometry', async () => {
    const mesh = layer();
    const positions = new Float32Array(Math.ceil((PREPARATION_CHUNK_SIZE * 2) / 9) * 9);
    await captureTestMeshGeometry(mesh, { positions });
    const before = meshLayers.read(mesh);
    positions[0] = 4;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    expect(() => meshLayers.setGeometryProperty(mesh, 'normals', new Float32Array(positions.length))).toThrow(
      /assign geometry/
    );
    await vi.waitFor(() => expect(meshLayers.read(mesh).positions?.[0]).toBe(4));
    const after = meshLayers.read(mesh);
    expect(after.positions?.[0]).toBe(4);
    expect(before.positions?.[0]).toBe(0);
  });

  it.each([9, 90_000])('validates only the selected scalars in %i position values', async length => {
    const mesh = layer();
    const positions = new Float32Array(length);
    const normals = new Float32Array(length);
    await captureTestMeshGeometry(mesh, { positions, normals });
    positions[0] = 2;
    positions[3] = NaN;
    const finite = vi.spyOn(Number, 'isFinite');
    let checks: number;
    try {
      meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 0, count: 1 });
      checks = finite.mock.calls.length;
    } finally {
      finite.mockRestore();
    }
    expect(checks).toBe(3);
    expect(meshLayers.read(mesh).positions?.slice(0, 4)).toEqual(new Float32Array([2, 0, 0, 0]));
  });

  it('detaches shared attributes once for a batch and preserves render and body snapshots', () => {
    const mesh = layer();
    const positions = new Float32Array(18);
    meshLayers.replaceGeometry(mesh, { positions });
    const rendered = meshLayers.take(mesh);
    const body = meshLayers.getPartGeometry(mesh);
    const copies = vi.spyOn(Float32Array.prototype, 'slice');
    let copyCount: number;
    try {
      for (let start = 0; start < 3; start += 1) {
        positions[start * 3] = start + 1;
        meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start, count: 1 });
      }
      copyCount = copies.mock.calls.length;
    } finally {
      copies.mockRestore();
    }
    expect(copyCount).toBe(1);
    expect(rendered.positions).toEqual(new Float32Array(18));
    expect(body?.positions).toBe(rendered.positions);
    const next = meshLayers.read(mesh);
    expect(next.positions?.slice(0, 9)).toEqual(new Float32Array([1, 0, 0, 2, 0, 0, 3, 0, 0]));
    positions[0] = 4;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 });
    expect(next.positions?.[0]).toBe(1);
    expect(meshLayers.read(mesh).positions?.[0]).toBe(4);
  });

  it('retains topology for array replacements that preserve the vertex layout', () => {
    const mesh = layer();
    meshLayers.replaceGeometry(mesh, { positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) });
    const initial = meshLayers.read(mesh).topologyVersion;
    meshLayers.setGeometryProperty(mesh, 'positions', new Float32Array(9).fill(1));
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial);

    meshLayers.setGeometryProperty(mesh, 'positions', new Float32Array(12));
    meshLayers.setGeometryProperty(mesh, 'uvs', new Float32Array(8));
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial + 2);
    meshLayers.setGeometryProperty(mesh, 'uvs', new Float32Array(8).fill(1));
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial + 2);

    meshLayers.setGeometryProperty(mesh, 'normals', new Float32Array(12));
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial + 3);
    meshLayers.setGeometryProperty(mesh, 'normals', new Float32Array(12).fill(1));
    expect(meshLayers.read(mesh).topologyVersion).toBe(initial + 3);
  });

  it('reuses private index storage between snapshots without cloning topology history', () => {
    const mesh = layer();
    const positions = new Float32Array(12);
    const indices = new Uint32Array([0, 1, 2]);
    meshLayers.replaceGeometry(mesh, { positions, indices });
    const before = meshLayers.read(mesh);
    const copies = vi.spyOn(Uint32Array.prototype, 'slice');
    let copyCount: number;
    try {
      indices[1] = 3;
      meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices, start: 1, count: 1 });
      indices[2] = 1;
      meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices, start: 2, count: 1 });
      copyCount = copies.mock.calls.length;
    } finally {
      copies.mockRestore();
    }
    expect(copyCount).toBe(1);
    expect(before.indices).toEqual(new Uint32Array([0, 1, 2]));
    const after = meshLayers.read(mesh);
    expect(after.indices).toEqual(new Uint32Array([0, 3, 1]));
    expect(after.topologyVersion).toBe(before.topologyVersion + 2);
    indices[1] = 4;
    expect(() =>
      meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices, start: 1, count: 1 })
    ).toThrow();
    expect(meshLayers.read(mesh).indices).toBe(after.indices);
  });

  it('requires a valid complete geometry when repairing an invalid base through a range', () => {
    const mesh = layer();
    const positions = new Float32Array(9);
    const normals = new Float32Array(9);
    normals[0] = NaN;
    meshLayers.replaceGeometry(mesh, { positions, normals });
    const before = meshLayers.read(mesh);
    positions[0] = 1;
    expect(() => meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, count: 1 })).toThrow();
    expect(meshLayers.read(mesh).positions).toBe(before.positions);
    normals[0] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'normals', source: normals, count: 1 });
    expect(meshLayers.read(mesh)).toMatchObject({ geometryError: false, ready: true });
    expect(before.normals?.[0]).toBeNaN();
  });

  it('tracks alpha through selected publications, empty edits, and removal of the last nonopaque color', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const colors = new Float32Array(12).fill(1);
    const expected = colors.slice();
    meshLayers.replaceGeometry(mesh, { positions, colors });
    const opaque = meshLayers.read(mesh);
    colors[3] = 0.5;
    expect(meshLayers.read(mesh).transparent).toBe(false);
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 0, count: 0 });
    expect(meshLayers.read(mesh).transparent).toBe(false);
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 0, count: 1 });
    expect(meshLayers.read(mesh).transparent).toBe(true);
    colors[7] = 0;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 1, count: 1 });
    colors[3] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 0, count: 1 });
    expect(meshLayers.read(mesh).transparent).toBe(true);
    colors[7] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 1, count: 1 });
    expect(meshLayers.read(mesh).transparent).toBe(false);

    for (let step = 0; step < 40; step += 1) {
      const start = step % 3;
      const count = Math.min(3 - start, step % 4);
      colors[start * 4 + 3] = requiredAt([0, 0.5, 1] as const, Math.floor(step / 3) % 3);
      expected.set(colors.subarray(start * 4, (start + count) * 4), start * 4);
      meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start, count });
      const data = meshLayers.read(mesh);
      expect(data.colors).toEqual(expected);
      expect(data.transparent).toBe(expected.some((value, index) => index % 4 === 3 && value < 1));
    }
    expect(opaque.transparent).toBe(false);
    expect(opaque.colors).toEqual(new Float32Array(12).fill(1));
  });

  it('preserves alpha counts after rejected publications and refreshes them for replacements', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const colors = new Float32Array(12).fill(1);
    colors[11] = 0.999;
    meshLayers.replaceGeometry(mesh, { positions, colors });
    const before = meshLayers.read(mesh);
    expect(before.transparent).toBe(true);
    colors[8] = NaN;
    colors[11] = 1;
    expect(() =>
      meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 2, count: 1 })
    ).toThrow();
    expect(meshLayers.read(mesh).colors).toBe(before.colors);
    expect(meshLayers.read(mesh).transparent).toBe(true);
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 0, count: 1 });
    expect(meshLayers.read(mesh).transparent).toBe(true);
    colors[8] = 1;
    meshLayers.publishGeometry(mesh, { attribute: 'colors', source: colors, start: 2, count: 1 });
    expect(meshLayers.read(mesh).transparent).toBe(false);
    meshLayers.setColor(mesh, '#ffffff80');
    expect(meshLayers.read(mesh).transparent).toBe(true);
    meshLayers.setColor(mesh, '#ffffff');
    expect(meshLayers.read(mesh).transparent).toBe(false);
    colors[3] = 0;
    meshLayers.setGeometryProperty(mesh, 'colors', colors);
    expect(meshLayers.read(mesh).transparent).toBe(true);
    meshLayers.setGeometryProperty(mesh, 'colors', null);
    expect(meshLayers.read(mesh).transparent).toBe(false);
    meshLayers.replaceGeometry(mesh, { positions, colors: new Float32Array([0, 0, 0, NaN]) });
    expect(meshLayers.read(mesh).ready).toBe(false);
    meshLayers.replaceGeometry(mesh, { positions, colors: new Float32Array(12).fill(1) });
    expect(meshLayers.read(mesh)).toMatchObject({ ready: true, transparent: false });
  });

  it('retains indexed source ranges with their base version and clears both after consumption or topology changes', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = new Uint32Array([0, 1, 2]);
    meshLayers.replaceGeometry(mesh, { positions, indices });
    const before = meshLayers.take(mesh);
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 0, count: 1 });
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 1, count: 1 });
    const data = meshLayers.take(mesh);
    expect(data.geometryUploadRanges).toEqual([{ attribute: 'positions', offset: 0, size: 24 }]);
    expect(data.geometryUploadBaseVersions).toEqual({ positions: before.geometryVersions.positions });
    expect(meshLayers.take(mesh).geometryUploadBaseVersions).toEqual({});
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 2, count: 1 });
    indices.reverse();
    meshLayers.publishGeometry(mesh, { attribute: 'indices', source: indices });
    const replacement = meshLayers.take(mesh);
    expect(replacement.topologyVersion).toBeGreaterThan(data.topologyVersion);
    expect(replacement.geometryUploadRanges).toEqual([]);
    expect(replacement.geometryUploadBaseVersions).toEqual({});
    expect(data.geometryUploadBaseVersions).toEqual({ positions: before.geometryVersions.positions });
  });

  it('captures geometry, publishes only selected producer records, and drains upload ranges once', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    meshLayers.replaceGeometry(mesh, { positions });
    expect(meshLayers.registered(mesh)).toBe(true);
    const topology = meshLayers.read(mesh).topologyVersion;
    meshLayers.take(mesh);
    positions[0] = 8;
    positions[3] = 2;
    expect(meshLayers.read(mesh).positions?.[3]).toBe(1);
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 1, count: 1 });
    expect(meshLayers.read(mesh).positions?.[0]).toBe(0);
    expect(meshLayers.read(mesh).positions?.[3]).toBe(2);
    expect(meshLayers.read(mesh).topologyVersion).toBe(topology);
    expect(meshLayers.read(mesh).geometryUploadRanges).toEqual([{ attribute: 'positions', offset: 12, size: 12 }]);
    expect(meshLayers.take(mesh).geometryUploadRanges).toHaveLength(1);
    expect(meshLayers.take(mesh).geometryUploadRanges).toEqual([]);
  });

  it('preserves empty publications in the covered version window without publishing producer changes', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    meshLayers.replaceGeometry(mesh, { positions });
    const before = meshLayers.take(mesh);
    positions[0] = 8;
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 0, count: 0 });
    const empty = meshLayers.read(mesh);
    expect(empty.positions).toBe(before.positions);
    expect(empty.geometryVersions.positions).toBe(before.geometryVersions.positions + 1);
    expect(empty.geometryUploadBaseVersions).toEqual({ positions: before.geometryVersions.positions });
    expect(empty.geometryUploadRanges).toEqual([]);
    meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions, start: 1, count: 1 });
    const data = meshLayers.take(mesh);
    expect(data.geometryUploadBaseVersions).toEqual(empty.geometryUploadBaseVersions);
    expect(data.geometryUploadRanges).toEqual([{ attribute: 'positions', offset: 12, size: 12 }]);
    expect(empty.geometryUploadRanges).toEqual([]);
    expect(meshLayers.take(mesh).geometryUploadBaseVersions).toEqual({});
  });

  it('rejects invalid publication atomically and recovers invalid replacements', () => {
    const mesh = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    meshLayers.replaceGeometry(mesh, { positions });
    const before = meshLayers.read(mesh);
    positions[0] = NaN;
    expect(() => meshLayers.publishGeometry(mesh, { attribute: 'positions', source: positions })).toThrow();
    expect(meshLayers.read(mesh).positions).toEqual(before.positions);
    meshLayers.replaceGeometry(mesh, { positions: [1, 2, 3] });
    expect(meshLayers.read(mesh).geometryError).toBe(true);
    meshLayers.replaceGeometry(mesh, { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) });
    expect(meshLayers.read(mesh).geometryError).toBe(false);
    expect(() => meshLayers.read(document.createElement('div'))).toThrow(TypeError);
  });
});
