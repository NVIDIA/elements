// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('code CDN bundle lighthouse report', () => {
  test('statically imported bundle defers syntax and meets Lighthouse benchmarks', async () => {
    const report = await lighthouseRunner.getReport(
      'bundle-static',
      /* html */ `<script type="module">import '@nvidia-elements/code/bundles/index.js';</script>`
    );

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['syntax-runtime.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-json.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-javascript.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-html.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-markdown.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(40);
  });

  test('dynamically imported bundle defers syntax within its transfer budget', async () => {
    const report = await lighthouseRunner.getReport(
      'bundle-dynamic',
      /* html */ `<script type="module">import('@nvidia-elements/code/bundles/index.js');</script>`
    );

    expect(report.payload.javascript.requests['syntax-runtime.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-json.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-javascript.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-html.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-markdown.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(40);
  });

  test('CDN consumers request JSON syntax separately from the initial bundle', async () => {
    const report = await lighthouseRunner.getReport(
      'bundle-json',
      /* html */ `
      <nve-code-block language="json"><template>{"answer":42}</template></nve-code-block>
      <nve-code-textarea language="json"><label>JSON source</label><textarea>{"answer":42}</textarea></nve-code-textarea>
      <script type="module">import '@nvidia-elements/code/bundles/index.js';</script>
      `
    );

    expect(report.payload.javascript.requests['syntax-javascript.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-html.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-markdown.js']).toBeUndefined();
    expect(report.payload.javascript.requests['syntax-runtime.js']?.kb).toBeLessThan(10);
    expect(report.payload.javascript.requests['syntax-json.js']?.kb).toBeLessThan(2);
    expect(report.payload.javascript.kb).toBeLessThan(50);
  });
});
