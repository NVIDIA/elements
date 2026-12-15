// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('deprecated language entrypoint lighthouse report', () => {
  test('deprecated hyphenated route loads JSON syntax', async () => {
    const report = await lighthouseRunner.getReport(
      'deprecated-language-hyphenated',
      /* html */ `
      <nve-code-block language="json"><template>{"answer":42}</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/code-block/languages/json.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(11);
    expect(report.payload.javascript.kb).toBeLessThan(40);
  });

  test('deprecated legacy route loads JSON syntax', async () => {
    const report = await lighthouseRunner.getReport(
      'deprecated-language-legacy',
      /* html */ `
      <nve-code-block language="json"><template>{"answer":42}</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/codeblock/languages/json';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(11);
    expect(report.payload.javascript.kb).toBeLessThan(40);
  });

});
