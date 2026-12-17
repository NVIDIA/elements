// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

test('listbox should meet Lighthouse benchmarks', async () => {
  const report = await lighthouseRunner.getReport(
    'nve-listbox',
    /* html */ `
      <nve-listbox>
        <label for="mode">Run mode</label>
        <select id="mode" size="2">
          <option selected>Standard</option>
          <option>Priority</option>
        </select>
      </nve-listbox>
      <script type="module">
        import '@nvidia-elements/core/listbox/define.js';
      </script>
    `
  );

  expect(report.scores.performance).toBe(100);
  expect(report.scores.accessibility).toBe(100);
  expect(report.scores.bestPractices).toBe(100);
  expect(report.payload.javascript.kb).toBeLessThanOrEqual(18.7);
});
