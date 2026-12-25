// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { assertNativeWebGPUAdapter, WebGPUTestRunner, type WebGPUTestSession } from '@internals/vite/webgpu';
import {
  preparationSchedule,
  type UpdateMeasurement,
  type Backend,
  type Topology
} from '../../../../test/fixtures/webgpu/mesh-schedule.js';

const mode = 'measure';
const runner = new WebGPUTestRunner({
  projectRoot: resolve(import.meta.dirname, '../../../..'),
  fixture: 'test/fixtures/webgpu/mesh-preprocessing.ts',
  mode
});
const measurements: unknown[] = [];
let boundary: unknown;

beforeAll(async () => {
  boundary = await runner.inspectProductionBoundary({
    forbiddenTokens: ['__webgpuTestWorkload', 'mesh-preprocessing.ts'],
    isForbiddenFile: file => /\.test\./u.test(file)
  });
  await runner.open();
});
afterAll(async () => {
  try {
    if (measurements.length === 0) return;
    await runner.writeReport('mesh-preprocessing', {
      boundary,
      timingBoundary:
        'Publication to frame submission and queue completion. Includes animation-frame scheduling; these are not GPU timer measurements.',
      measurements
    });
  } finally {
    await runner.close();
  }
});

describe('native mesh preprocessing comparison', () => {
  test.each([32, 64, 128, 256])('compares CPU and GPU preparation for a grid with side %s', async side => {
    await comparePreparation(side, 'indexed');
  });
  test.each([64, 256])('compares CPU and GPU preparation for a nonindexed grid with side %s', async side => {
    await comparePreparation(side, 'nonindexed');
  });
});

interface MeshProfile {
  readonly backend: Backend;
  readonly side: number;
  readonly topology: Topology;
  readonly vertices: number;
}

async function comparePreparation(side: number, topology: Topology): Promise<void> {
  for (const { backend, run } of preparationSchedule()) {
    const session = await runner.load({ profile: `${backend}-${side}-${topology}` });
    try {
      assertNativeWebGPUAdapter(session.adapter);
      const environment = await runner.environmentReport(session);
      const profile = await session.call<MeshProfile>('getProfile');
      expect(profile).toMatchObject({ backend, side, topology });
      await measureUpdates(session, { environment, profile, run });
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  }
}

async function measureUpdates(
  session: WebGPUTestSession,
  context: {
    readonly environment: unknown;
    readonly profile: MeshProfile;
    readonly run: number;
  }
): Promise<void> {
  const { backend, side, vertices } = context.profile;
  for (const fraction of [1 / vertices, 0.01, 1]) {
    for (let warmup = 0; warmup < 3; warmup++) await session.call('update', fraction);
    const samples: UpdateMeasurement[] = [];
    for (let sample = 0; sample < 15; sample++) samples.push(await session.call('update', fraction));
    measurements.push({ ...context, backend, side, vertices, fraction, samples });
  }
}
