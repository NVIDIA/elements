// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('viewport detail lighthouse report', () => {
  test('viewport detail should meet lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport(
      'nve-viewport-detail',
      /* html */ `
      <nve-viewport style="width:600px;height:400px">
        <nve-viewport-detailset style="width:480px;height:320px">
          <nve-viewport-detail>
            <article>
              <h2 nve-text="heading sm">Deployment report</h2>
              <label>Report title <input name="title" value="Research" /></label>
            </article>
          </nve-viewport-detail>
        </nve-viewport-detailset>
      </nve-viewport>
      <script type="module">
        import '@nvidia-elements/viewport/detailset/define.js';
      </script>
    `
    );

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.kb).toBeLessThan(23.2);
  });
});
