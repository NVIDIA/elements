// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import { cloudSizes, type CloudScenario } from '../fixtures/playback/cloud-sizes.js';
import type * as Fixture from '../fixtures/playback/workload.js';
import { measure } from './measure.js';
import { profileFor, validateStreamRun } from './score.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/playback/workload.ts');

export async function measureStream(points: number, scenario: CloudScenario, prepared: boolean) {
  const profile = profileFor('quick');
  return runPerformance({
    name: `playback-${points}-${scenario}${prepared ? '-prepared' : ''}`,
    fixture,
    production: { '@nvidia-elements/scene/bundle.js': '/dist/bundles/index.js' },
    webgpu: 'native',
    profile: scenario === 'fixed' ? String(points) : `${points}-${scenario}`,
    timing: 'Scheduled frame release to CPU color submission, plus interaction latency',
    units: 'ms',
    measure: session => measure(session, { points, prepared, scenario, ...profile }),
    validate(result) {
      expect(result.visual.map(probe => probe.active)).toEqual(cloudSizes(points, scenario));
      expect(result.durationMs).toBe(profile.durationMs);
      validateStreamRun({ ...result, points, side: 'candidate', round: 1 }, scenario, prepared);
    }
  });
}
