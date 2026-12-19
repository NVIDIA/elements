// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';
describe('nve-code-input loading', () => {
  test('measures private form-field startup and checks accessibility', async () => {
    const report = await lighthouseRunner.getReport('nve-code-input', `
      <label for="field">Code value</label><nve-code-input id="field" name="source" value="const answer = 42;"></nve-code-input>
      <script type="module">import '@nvidia-elements/code/code-input/define.js'; await document.querySelector('nve-code-input').whenReady();</script>
    `);
    console.info('Private field startup performance measurement:', report.scores.performance);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['editor-engine.js']).toBeDefined();
    console.info('Editing fixture JavaScript transfer kB:', report.payload.javascript.kb);
  });
});
