// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('nve-code-editor loading', () => {
  test('keeps the unloaded resource surface lightweight and accessible', async () => {
    const report = await lighthouseRunner.getReport('nve-code-editor', `
      <nve-code-editor></nve-code-editor>
      <script type="module">import '@nvidia-elements/code/code-editor/define.js';</script>
    `);
    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['editor-engine.js']).toBeUndefined();
    expect(report.payload.javascript.requests['completion.extension.js']).toBeUndefined();
    console.info('Editing fixture JavaScript transfer kB:', report.payload.javascript.kb);
  });

  test('measures completion-enabled startup before interaction', async () => {
    const report = await lighthouseRunner.getReport('active-code-editor', `
      <nve-code-controller id="project"></nve-code-controller>
      <nve-code-editor id="source" commandfor="project" label="Source code" completion></nve-code-editor>
      <script type="module">
        import { MemoryCodeProvider } from '@nvidia-elements/code/resources';
        import '@nvidia-elements/code/code-controller/define.js';
        import '@nvidia-elements/code/code-editor/define.js';
        document.getElementById('project').provider = new MemoryCodeProvider([{ uri: 'app:///source', text: 'const answer = 42;' }]);
        const editor = document.getElementById('source');
        editor.src = 'app:///source';
        await editor.whenReady();
      </script>
    `);
    console.info('Completion-enabled startup performance measurement:', report.scores.performance);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['completion.extension.js']).toBeUndefined();
    console.info('Editing fixture JavaScript transfer kB:', report.payload.javascript.kb);
  });
});
