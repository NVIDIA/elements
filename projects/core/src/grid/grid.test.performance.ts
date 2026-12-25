// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import type * as Fixture from '../../test/fixtures/grid.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/grid.ts');

test('updates 120 records while scrolling to the last row', async () => {
  const steps = 120;
  await runPerformance({
    name: 'grid-scroll',
    fixture,
    production: { '@nvidia-elements/core/grid/define.js': '/dist/bundles/index.js' },
    units: 'ms',
    timing: 'Scroll and row text mutation to the next animation frame callback',
    warmup: 1,
    rounds: 3,
    measure: session => session.call('sample', steps),
    validate({ latency, checkpoints }) {
      expect(latency).toHaveLength(steps);
      expect(latency.every(value => value > 0 && Number.isFinite(value))).toBe(true);
      expect(checkpoints.map(entry => entry.step)).toEqual([0, 60, 119]);
      expect(checkpoints[0]?.visible[0]?.index).toBe(0);
      expect(checkpoints[1]?.visible.some(row => row.index === 60)).toBe(true);
      expect(checkpoints[2]?.visible.at(-1)?.index).toBe(119);
      for (const { step, visible, offset } of checkpoints) {
        expect(Math.abs(offset)).toBeLessThanOrEqual(1);
        expect(visible.length).toBeGreaterThan(1);
        for (const { index, text } of visible) expect(text).toBe(`${index}-${step}`);
      }
    }
  });
});
