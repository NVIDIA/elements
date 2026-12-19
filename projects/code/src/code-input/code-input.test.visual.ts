// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { visualRunner } from '@internals/vite';

describe('code-input visual', () => {
  test('renders form labels and editing states in light', async () => {
    const report = await visualRunner.render('code-input.light', stateTemplate('light'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-input')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('renders form labels and editing states in dark', async () => {
    const report = await visualRunner.render('code-input.dark', stateTemplate('dark'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-input')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('renders editable wrapping and horizontal scrolling in light', async () => {
    const report = await visualRunner.render('code-input-wrapping.light', wrappingTemplate('light'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-input')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('renders editable wrapping and horizontal scrolling in dark', async () => {
    const report = await visualRunner.render('code-input-wrapping.dark', wrappingTemplate('dark'), {
      waitFor: async evaluate => {
        await evaluate(
          () =>
            document.body.dataset.ready === 'true' &&
            [...document.querySelectorAll('nve-code-input')].every(source =>
              source.shadowRoot?.querySelector('.nve-code-string')
            )
        );
      }
    });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});

function stateTemplate(theme: string): string {
  return /* html */ `
    <style>
      nve-code-input {
        --font-family: Inter;
        font-size: 14px;
        line-height: 20px;
        /* Preserve source text while stabilizing glyph rendering across platforms. */
        -webkit-text-security: disc;
      }
    </style>
    <form nve-layout="column gap:lg align:horizontal-stretch" style="width: 480px">
      <div nve-layout="column gap:xs align:horizontal-stretch">
        <label for="source">••••••</label>
        <nve-code-input id="source" name="source" language="javascript" value='const model = {
  name: "atlas",
  version: 3
};' style="--height: 8rem; --min-height: 0"></nve-code-input>
      </div>
      <div nve-layout="column gap:xs align:horizontal-stretch">
        <label for="readonly">••••••</label>
        <nve-code-input id="readonly" name="readonly" language="javascript" value='const model = {
  name: "atlas",
  version: 3
};' readonly style="--height: 8rem; --min-height: 0"></nve-code-input>
      </div>
      <div nve-layout="column gap:xs align:horizontal-stretch">
        <label for="disabled">••••••</label>
        <nve-code-input id="disabled" name="disabled" language="javascript" value='const model = {
  name: "atlas",
  version: 3
};' disabled style="--height: 8rem; --min-height: 0"></nve-code-input>
      </div>
    </form>
    <script type="module">
      document.documentElement.setAttribute('nve-theme', '${theme} inter');
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/javascript.js';
      const fonts = await document.fonts.load('14px Inter');
      if (!fonts.length) throw new Error('The visual fixture font did not load');
      const fields = [...document.querySelectorAll('nve-code-input')];
      await Promise.all(fields.map(field => field.whenReady()));
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.body.dataset.ready = 'true';
    </script>
  `;
}

function wrappingTemplate(theme: string): string {
  return /* html */ `
    <style>
      nve-code-input {
        --font-family: Inter;
        font-size: 14px;
        line-height: 20px;
        /* Preserve source text while stabilizing glyph rendering across platforms. */
        -webkit-text-security: disc;
      }
    </style>
    <form nve-layout="column gap:lg align:horizontal-stretch" style="width: 480px">
      <div nve-layout="column gap:xs align:horizontal-stretch">
        <label for="unwrapped">••••••</label>
        <nve-code-input id="unwrapped" name="unwrapped" language="javascript" value='export const greeting = "Hello from a source line long enough to demonstrate wrapping in a bounded editor.";' style="--height: 8rem; --min-height: 0"></nve-code-input>
      </div>
      <div nve-layout="column gap:xs align:horizontal-stretch">
        <label for="wrapped">••••••</label>
        <nve-code-input id="wrapped" name="wrapped" language="javascript" value='export const greeting = "Hello from a source line long enough to demonstrate wrapping in a bounded editor.";' line-wrap style="--height: 8rem; --min-height: 0"></nve-code-input>
      </div>
    </form>
    <script type="module">
      document.documentElement.setAttribute('nve-theme', '${theme} inter');
      import '@nvidia-elements/code/code-input/define.js';
      import '@nvidia-elements/code/languages/javascript.js';
      const fonts = await document.fonts.load('14px Inter');
      if (!fonts.length) throw new Error('The visual fixture font did not load');
      const fields = [...document.querySelectorAll('nve-code-input')];
      await Promise.all(fields.map(field => field.whenReady()));
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.body.dataset.ready = 'true';
    </script>
  `;
}
