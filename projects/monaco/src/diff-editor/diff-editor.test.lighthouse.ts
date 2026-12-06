// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('monaco-diff-editor lighthouse report', () => {
  test('monaco-diff-editor should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport('nve-monaco-diff-editor', /* html */`
      <nve-monaco-diff-editor></nve-monaco-diff-editor>
      <script type="module">
        import '@nvidia-elements/monaco/diff-editor/define.js';

        const diffEditorEl = document.querySelector('nve-monaco-diff-editor');
        diffEditorEl.addEventListener('ready', (event) => {
          const { editor, monaco } = event.target;
          const original = monaco.editor.createModel(
            'Hello World!',
            'plaintext',
            monaco.Uri.parse('diff:///src/example.txt')
          );
          const modified = monaco.editor.createModel(
            'Hello world!',
            'plaintext',
            monaco.Uri.parse('file:///src/example.txt')
          );
          editor.setModel({ original, modified });
        });
      </script>
    `);

    expect(report.scores.performance).toBeGreaterThanOrEqual(71);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThan(1415);
    expect(report.payload.javascript.requests['index.js'].kb).toBeLessThan(10.6);
    expect(report.payload.javascript.requests['editor2.global.css.js'].kb).toBeLessThan(100);
    expect(report.payload.javascript.requests['editor2.main.css.js'].kb).toBeLessThan(29);
    expect(report.payload.javascript.requests['dist.js'].kb).toBeLessThan(1192);
    expect(report.payload.javascript.requests['dark.json.js'].kb).toBeLessThan(3);
    expect(report.payload.javascript.requests['light.json.js'].kb).toBeLessThan(3);
    expect(report.payload.javascript.requests['editor2.worker.js'].kb).toBeLessThan(88);
  });
});
