// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { getWebGPUTestMode, WebGPUTestRunner, type WebGPUTestSession } from '@internals/vite/webgpu';
import { preparationSchedule, type UpdateMeasurement } from '../../../../test/fixtures/webgpu/mesh-schedule.js';
import { processMeshGeometry } from './processing.js';

const mode = getWebGPUTestMode();
const runner = new WebGPUTestRunner({
  projectRoot: resolve(import.meta.dirname, '../../../..'),
  fixture: 'test/fixtures/webgpu/mesh-preprocessing.ts',
  mode
});

beforeAll(async () => {
  if (mode === 'check') {
    await runner.inspectProductionBoundary({
      forbiddenTokens: ['__webgpuTestWorkload', 'mesh-preprocessing.ts'],
      isForbiddenFile: file => /\.test\./u.test(file)
    });
    await runner.open();
  }
});
afterAll(() => runner.close());

interface GeometrySource {
  readonly positions: number[];
  readonly indices?: number[];
  readonly colors?: number[];
  readonly uvs?: number[];
}

async function expectGeometry(session: WebGPUTestSession): Promise<void> {
  expect(session.errors).toEqual([]);
  const source = await session.call<GeometrySource>('getSource');
  const reference = processMeshGeometry({
    positions: Float32Array.from(source.positions),
    indices: source.indices ? Uint32Array.from(source.indices) : null,
    colors: source.colors ? Float32Array.from(source.colors) : null,
    uvs: source.uvs ? Float32Array.from(source.uvs) : null,
    normals: null
  });
  if (!reference) throw new Error('The mesh reference is empty.');
  const expected = [reference.positions, reference.normals, reference.uploadUvs, reference.uploadColors];
  const comparison = await session.call<Array<{ length: number; maxError: number; nonfinite: number }>>(
    'compareGeometry',
    expected.map(values => Array.from(values))
  );
  expect(comparison).toHaveLength(expected.length);
  for (const [index, values] of expected.entries()) {
    const attribute = comparison[index];
    expect(attribute?.length).toBe(values.length);
    expect(attribute?.nonfinite).toBe(0);
    expect(attribute?.maxError, JSON.stringify({ index, comparison })).toBeLessThanOrEqual(index === 1 ? 0.00001 : 0);
  }
}

describe.runIf(mode === 'check')('GPU mesh preprocessing through the production renderer', () => {
  test('keeps CPU and GPU adjacent and alternates the first backend across runs', () => {
    expect([...preparationSchedule()]).toEqual([
      { run: 0, backend: 'cpu' },
      { run: 0, backend: 'gpu' },
      { run: 1, backend: 'gpu' },
      { run: 1, backend: 'cpu' },
      { run: 2, backend: 'cpu' },
      { run: 2, backend: 'gpu' }
    ]);
  });

  test('matches CPU attributes after initial preparation, partial edits, and full updates, with stable picking', async () => {
    const session = await runner.load({ profile: 'check-64', observeWebGPU: true });
    try {
      await expectGeometry(session);
      expect(await session.call('pick')).toEqual({ layer: true, kind: 'instance' });
      for (const fraction of [1 / 4_096, 0.01, 1]) {
        await session.resetObserver();
        const result = await session.call<{ uploadedBytes: number; allocatedBytes: number }>('update', fraction);
        expect(result.uploadedBytes).toBe(Math.max(1, Math.floor(4_096 * fraction)) * 12);
        expect(result.allocatedBytes).toBe(0);
        await expectGeometry(session);
      }
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });

  test('matches winding, degenerate normals, UVs, colors, and nonindexed topology', async () => {
    const session = await runner.load({ profile: 'check-64' });
    try {
      const positions = [0, 0, 0, 1, 0, 0.5, 0, 1, 0, 0, 0, 0];
      const colors = [1, 0, 0, 1, 0, 1, 0, 0.5, 0, 0, 1, 0, 1, 1, 1, 1];
      const uvs = [0, 0, 1, 0, 0, 1, 1, 1];
      const indices = Array<number[]>(2_000).fill([0, 1, 2, 0, 2, 1, 3, 3, 3]).flat();
      await session.call('setGeometry', { positions, colors, uvs, indices });
      await expectGeometry(session);
      const colorUpdate = await session.call<UpdateMeasurement>('updateColor');
      expect(colorUpdate.uploadedBytes).toBe(16);
      expect(colorUpdate.allocatedBytes).toBe(0);
      await expectGeometry(session);
      const expanded = indices.flatMap(index => positions.slice(index * 3, index * 3 + 3));
      await session.call('setGeometry', { positions: expanded });
      await expectGeometry(session);
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });

  test('preserves CPU precision for extreme and tiny coordinates', async () => {
    const session = await runner.load({ profile: 'check-64' });
    try {
      for (const scale of [3.4028234663852886e38, 1e-20]) {
        const positions = [-scale, 0, 0, scale, 0, scale, 0, scale, 0];
        const indices = Array.from({ length: 18_000 }, (_, index) => index % 3);
        await session.call('setGeometry', { positions, indices });
        await expectGeometry(session);
      }
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });
});
