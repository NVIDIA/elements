// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import type * as Fixture from '../../test/fixtures/detailset.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/detailset.ts');

test('pans and zooms 100 detail sets across the reduced detail threshold', async () => {
  await runPerformance({
    name: 'detailset-pan-zoom',
    fixture,
    production: { '@nvidia-elements/viewport/detailset/define.js': '/dist/bundles/index.js' },
    units: 'ms',
    timing: 'Consecutive animation frame timestamps during pan and zoom, excluding endpoint checks',
    warmup: 1,
    rounds: 3,
    measure: session => session.call('sample', 60),
    validate({ intervals, levels, pan, scale }) {
      expect(intervals).toHaveLength(120);
      expect(intervals.every(value => value > 0 && Number.isFinite(value))).toBe(true);
      expect([pan, scale]).toEqual([0, 0.4]);
      expect(levels.map(entry => entry.level)).toEqual(['full', 'reduced']);
      for (const { level, active, pan: position, left, rendered } of levels) {
        expect(position).toBe(level === 'full' ? 100 : 0);
        expect(left).toBeCloseTo(level === 'full' ? 12 : 48, 0);
        expect(rendered).toEqual([level === 'full' ? '' : 'reduced']);
        expect(active).toEqual(
          Array.from({ length: 12 }, (_, index) => ({
            index,
            level,
            slot: level === 'full' ? '' : 'reduced'
          }))
        );
      }
    }
  });
});
