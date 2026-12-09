// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('monaco-problems lighthouse report', () => {
  test('monaco-problems should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport('nve-monaco-problems', /* html */`
      <nve-monaco-problems></nve-monaco-problems>
      <script type="module">
        import '@nvidia-elements/monaco/problems/define.js';
      </script>
    `);

    expect(report.scores.performance).toBeGreaterThanOrEqual(90);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThan(1460);
    expect(report.payload.javascript.requests['index.js'].kb).toBeLessThan(14);
    expect(report.payload.javascript.requests['editor2.global.css.js'].kb).toBeLessThan(100);
    expect(report.payload.javascript.requests['editor2.main.css.js'].kb).toBeLessThan(29);
    expect(report.payload.javascript.requests['dist.js'].kb).toBeLessThan(1220);
    expect(report.payload.javascript.requests['dark.json.js'].kb).toBeLessThan(3);
    expect(report.payload.javascript.requests['light.json.js'].kb).toBeLessThan(3);
    expect(report.payload.javascript.requests['problems-format.css.js'].kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['editor2.worker.js'].kb).toBeLessThan(89);
  });
});
