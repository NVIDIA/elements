// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('steps lighthouse report', () => {
  test('steps should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport(
      'nve-steps',
      /* html */ `
      <nve-steps>
        <nve-steps-item>Step 1</nve-steps-item>
        <nve-steps-item selected>Step 2</nve-steps-item>
        <!-- Mirror ElementInternals.ariaDisabled for the Lighthouse contrast audit. -->
        <!-- https://github.com/dequelabs/axe-core/pull/5080 -->
        <nve-steps-item disabled aria-disabled="true">Step 3</nve-steps-item>
      </nve-steps>
      <script type="module">
        import '@nvidia-elements/core/steps/define.js';
      </script>
    `
    );

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThanOrEqual(23.6);
  });
});
