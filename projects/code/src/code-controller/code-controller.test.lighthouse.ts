// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('nve-code-controller loading', () => {
  test('keeps an unopened resource authority lightweight and accessible', async () => {
    const report = await lighthouseRunner.getReport('nve-code-controller', `
      <nve-code-controller></nve-code-controller>
      <script type="module">
        import '@nvidia-elements/code/code-controller/define.js';
        import { MemoryCodeProvider } from '@nvidia-elements/code/resources';
        document.querySelector('nve-code-controller').provider = new MemoryCodeProvider([
          { uri: 'app:///source', text: 'const answer = 42;' }
        ]);
      </script>
    `);
    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['text-session.js']).toBeUndefined();
    expect(report.payload.javascript.requests['editor-engine.js']).toBeUndefined();
    console.info('Editing fixture JavaScript transfer kB:', report.payload.javascript.kb);
  });
});
