// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';
describe('resource editing first paint', () => {
  test('measures basic resource-view startup and checks accessibility', async () => {
    const report = await lighthouseRunner.getReport('basic-code-editor', `
      <nve-code-controller id="project"></nve-code-controller>
      <nve-code-editor id="source" commandfor="project" label="Source code"></nve-code-editor>
      <script type="module">
        import { MemoryCodeProvider } from '@nvidia-elements/code/resources';
        import '@nvidia-elements/code/code-controller/define.js';
        import '@nvidia-elements/code/code-editor/define.js';
        document.getElementById('project').provider = new MemoryCodeProvider([{ uri: 'app:///source', text: 'const answer = 42;' }]);
        const editor = document.getElementById('source');
        editor.src = 'app:///source';
        await editor.whenReady();
      </script>`);
    console.info('Resource editing performance measurement:', report.scores.performance);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['editor-engine.js']).toBeDefined();
    console.info('Editing fixture JavaScript transfer kB:', report.payload.javascript.kb);
  });
});
