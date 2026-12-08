// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('page-loader lighthouse report', () => {
  test('page-loader should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport('nve-page-loader', /* html */`
      <style>
        nve-page-loader::part(progress-ring) {
          --animation-duration: 0s;
        }
      </style>
      <nve-page-loader popover="auto" aria-label="page-loader">Loading</nve-page-loader>
      <script type="module">
        import '@nvidia-elements/core/page-loader/define.js';
      </script>
    `);

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThanOrEqual(17);
  });
});
