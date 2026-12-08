// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('date lighthouse report', () => {
  test('date should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport('nve-date', /* html */`
      <nve-date>
        <label>label</label>
        <input type="date" />
      </nve-date>
      <script type="module">
        import '@nvidia-elements/core/date/define.js';
      </script>
    `);

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThanOrEqual(24.9);
  });
});
