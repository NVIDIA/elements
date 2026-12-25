// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import type * as Fixture from '../../test/fixtures/playback/trajectories.js';
import {
  measureTrajectories,
  summarizeTrajectoryObservation,
  trajectoryProfiles,
  validateTrajectoryEdits
} from '../../test/playback/trajectory-measure.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/playback/trajectories.ts');

test('appends, edits, and replaces vertices in 1,000 and 10,000 vertex trajectories', async () => {
  await runPerformance({
    name: 'line-publication',
    fixture,
    webgpu: 'observe',
    production: { '@nvidia-elements/scene/bundle.js': '/dist/bundles/index.js' },
    units: 'ms',
    timing:
      'CPU vertex preparation and synchronous publication measured separately, with a color submission between edits',
    measure: measureTrajectories,
    validate({ samples }, observed) {
      expect(samples).toHaveLength(trajectoryProfiles.length);
      for (const [index, sample] of samples.entries()) {
        const profile = trajectoryProfiles[index];
        if (!profile) throw new Error('Unexpected trajectory profile.');
        validateTrajectoryEdits(sample.edits, profile, observed);
        if (observed) expect(summarizeTrajectoryObservation(sample).bytes).toBeGreaterThan(0);
        else expect(sample.traffic).toBeUndefined();
      }
    }
  });
});
