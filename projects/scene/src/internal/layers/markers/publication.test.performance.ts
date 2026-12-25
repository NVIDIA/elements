// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import type * as Fixture from '../../../../test/fixtures/playback/scattered.js';
import {
  markerProfiles,
  measureMarkers,
  measureScattered,
  scatteredProfiles,
  summarizeScattered,
  validateMarkerWrites,
  validateScatteredWrites
} from '../../../../test/playback/scattered-measure.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/playback/scattered.ts');

for (const [name, profiles, measure, verify] of [
  ['cubes', scatteredProfiles, measureScattered, validateScatteredWrites],
  ['markers', markerProfiles, measureMarkers, validateMarkerWrites]
] as const) {
  test('publishes contiguous, spaced, and random edits across 10,000 ' + name, async () => {
    await runPerformance({
      name: name + '-publication',
      fixture,
      production: { '@nvidia-elements/scene/bundle.js': '/dist/bundles/index.js' },
      webgpu: 'observe',
      units: 'ms',
      timing: 'CPU edit time and intervals between color submissions',
      measure: (session, observed) => measure(session, observed, 'candidate'),
      validate({ samples }, observed) {
        expect(samples).toHaveLength(profiles.length);
        for (const [index, sample] of samples.entries()) {
          const profile = profiles[index];
          if (!profile) throw new Error('Unexpected marker profile.');
          expect(sample.edits.at(-1)?.index).toBe(sample.scheduled - 1);
          if (observed) expect(verify(sample, profile.indices).writes).toBeGreaterThan(0);
          else {
            expect(sample.traffic).toBeUndefined();
            expect(summarizeScattered(sample).interval.count).toBeGreaterThan(0);
          }
        }
      }
    });
  });
}
