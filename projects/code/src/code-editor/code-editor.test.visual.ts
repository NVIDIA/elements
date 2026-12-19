// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { visualRunner } from '@internals/vite';

describe('code-editor visual', () => {
  test('renders syntax, gutters, and wrapping in light', async () => {
    const report = await visualRunner.render('code-editor.light', template('light'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-editor')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('renders syntax, gutters, and wrapping in dark', async () => {
    const report = await visualRunner.render('code-editor.dark', template('dark'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-editor')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});

function template(theme: string): string {
  return /* html */ `
    <style>
      nve-code-editor {
        --font-family: Inter;
        font-size: 14px;
        line-height: 20px;
        /* Preserve source text while stabilizing glyph rendering across platforms. */
        -webkit-text-security: disc;
      }
    </style>
    <main style="width: 480px">
      <nve-code-controller id="project">
        <nve-code-editor src="app:///example.js" label="Source code" language="javascript" line-numbers style="--height: 10rem"></nve-code-editor>
        <nve-code-editor src="app:///example.js" label="Read-only source" language="javascript" line-numbers line-wrap readonly style="--height: 10rem"></nve-code-editor>
      </nve-code-controller>
    </main>
    <script type="module">
      document.documentElement.setAttribute('nve-theme', '${theme} inter');
      import '@nvidia-elements/code/code-controller/define.js';
      import '@nvidia-elements/code/code-editor/define.js';
      import '@nvidia-elements/code/languages/javascript.js';
      import { MemoryCodeProvider } from '@nvidia-elements/code/resources';
      document.querySelector('#project').provider = new MemoryCodeProvider([{
        uri: 'app:///example.js', text: 'export const greeting = "Hello from a source line long enough to demonstrate wrapping in a bounded editor.";'
      }]);
      const fonts = await document.fonts.load('14px Inter');
      if (!fonts.length) throw new Error('The visual fixture font did not load');
      const editors = [...document.querySelectorAll('nve-code-editor')];
      await Promise.all(editors.map(editor => editor.whenReady()));
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.body.dataset.ready = 'true';
    </script>
  `;
}
