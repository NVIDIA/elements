// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('progress-ring lighthouse report', () => {
  test('progress-ring should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport('nve-progress-ring', /* html */`
      <nve-progress-ring aria-label="progress" value="50"></nve-progress-ring>
      <script type="module">
        import '@nvidia-elements/core/progress-ring/define.js';
      </script>
    `);

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThanOrEqual(13.5);
  });
});
