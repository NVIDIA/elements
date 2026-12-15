// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('language entrypoint lighthouse report', () => {
  test('importing language registrations does not request syntax implementations', async () => {
    const report = await lighthouseRunner.getReport(
      'language-registrations',
      /* html */ `
      <script type="module">
        import('@nvidia-elements/code/languages/css.js');
        import('@nvidia-elements/code/languages/go.js');
        import('@nvidia-elements/code/languages/html.js');
        import('@nvidia-elements/code/languages/javascript.js');
        import('@nvidia-elements/code/languages/json.js');
        import('@nvidia-elements/code/languages/markdown.js');
        import('@nvidia-elements/code/languages/python.js');
        import('@nvidia-elements/code/languages/tsx.js');
        import('@nvidia-elements/code/languages/typescript.js');
        import('@nvidia-elements/code/languages/xml.js');
        import('@nvidia-elements/code/languages/yaml.js');
      </script>
      `
    );

    expect(report.payload.javascript.requests['css.js']).toBeDefined();
    expect(report.payload.javascript.requests['css.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['go.js']).toBeDefined();
    expect(report.payload.javascript.requests['go.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['html.js']).toBeDefined();
    expect(report.payload.javascript.requests['html.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['javascript.js']).toBeDefined();
    expect(report.payload.javascript.requests['javascript.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['json.js']).toBeDefined();
    expect(report.payload.javascript.requests['json.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['markdown.js']).toBeDefined();
    expect(report.payload.javascript.requests['markdown.js']!.kb).toBeLessThan(1.5);
    expect(report.payload.javascript.requests['python.js']).toBeDefined();
    expect(report.payload.javascript.requests['python.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['tsx.js']).toBeDefined();
    expect(report.payload.javascript.requests['tsx.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['typescript.js']).toBeDefined();
    expect(report.payload.javascript.requests['typescript.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['xml.js']).toBeDefined();
    expect(report.payload.javascript.requests['xml.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['yaml.js']).toBeDefined();
    expect(report.payload.javascript.requests['yaml.js']!.kb).toBeLessThan(1);
    expect(report.payload.javascript.requests['dist.js']).toBeUndefined();
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(13);
  });

  test('css loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-css',
      /* html */ `
      <nve-code-block language="css"><template>a { color: red; }</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/css.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(18);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(44);
  });

  test('go loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-go',
      /* html */ `
      <nve-code-block language="go"><template>package main</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/go.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(22);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(47);
  });

  test('html loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-html',
      /* html */ `
      <nve-code-block language="html"><template>&lt;article&gt;Ready&lt;/article&gt;</template></nve-code-block>
      <script type="module">
        await import('@nvidia-elements/code/code-block/define.js');
        await import('@nvidia-elements/code/languages/html.js');
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(28);
    expect(report.payload.javascript.requests['html-parser.js']?.kb).toBeLessThan(57);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(88);
  });

  test('javascript loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-javascript',
      /* html */ `
      <nve-code-block language="javascript"><template>const count = 42;</template></nve-code-block>
      <script type="module">
        await import('@nvidia-elements/code/code-block/define.js');
        await import('@nvidia-elements/code/languages/javascript.js');
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(28);
    expect(report.payload.javascript.requests['javascript-parser.js']?.kb).toBeLessThan(57);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(88);
  });

  test('json loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-json',
      /* html */ `
      <nve-code-block language="json"><template>{"count":42}</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/json.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(11);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(36);
  });

  test('markdown loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-markdown',
      /* html */ `
      <nve-code-block language="markdown"><template># Ready</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/markdown.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(28);
    expect(report.payload.javascript.requests['markdown-parser.js']?.kb).toBeLessThan(104);
    expect(report.payload.javascript.kb).toBeLessThan(137);
  });

  test('python loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-python',
      /* html */ `
      <nve-code-block language="python"><template>print("Ready")</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/python.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(27);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(53);
  });

  test('tsx loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-tsx',
      /* html */ `
      <nve-code-block language="tsx"><template>const card = &lt;Card /&gt;;</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/tsx.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(28);
    expect(report.payload.javascript.requests['tsx-parser.js']?.kb).toBeLessThan(57);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(85);
  });

  test('typescript loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-typescript',
      /* html */ `
      <nve-code-block language="typescript"><template>const count: number = 42;</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/typescript.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(28);
    expect(report.payload.javascript.requests['typescript-parser.js']?.kb).toBeLessThan(57);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(85);
  });

  test('xml loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-xml',
      /* html */ `
      <nve-code-block language="xml"><template>&lt;status /&gt;</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/xml.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(14);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(40);
  });

  test('yaml loads its syntax within transfer budgets', async () => {
    const report = await lighthouseRunner.getReport(
      'language-yaml',
      /* html */ `
      <nve-code-block language="yaml"><template>status: ready</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/yaml.js';
        import '@nvidia-elements/code/code-block/define.js';
      </script>
      `
    );

    expect(report.payload.javascript.requests['index.js']?.kb).toBeLessThan(25);
    expect(report.payload.javascript.requests['dist.js']?.kb).toBeLessThan(15);
    expect(report.payload.javascript.requests['markdown-parser.js']).toBeUndefined();
    expect(report.payload.javascript.kb).toBeLessThan(41);
  });

  test('keeps combined language loading within budget with Markdown loaded first', async () => {
    const report = await lighthouseRunner.getReport(
      'languages-markdown-first',
      /* html */ `
      <nve-code-block id="markdown"><template># Example</template></nve-code-block>
      <nve-code-block id="python"><template>print(42)</template></nve-code-block>
      <nve-code-block id="javascript"><template>const answer = 42;</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/markdown.js';
        import '@nvidia-elements/code/languages/python.js';
        await import('@nvidia-elements/code/code-block/define.js');
        await import('@nvidia-elements/code/languages/javascript.js');
        async function waitForHighlight(element) {
          const deadline = performance.now() + 5000;
          while (performance.now() < deadline) {
            const highlighted = [...CSS.highlights.values()].some(highlight =>
              [...highlight].some(range => element.shadowRoot?.contains(range.startContainer))
            );
            if (highlighted) return;
            await new Promise(resolve => setTimeout(resolve, 10));
          }
          throw new Error('Language highlighting did not become available');
        }
        async function loadInOrder() {
          const markdown = document.querySelector('#markdown');
          const python = document.querySelector('#python');
          const javascript = document.querySelector('#javascript');
          markdown.language = 'markdown';
          await waitForHighlight(markdown);
          python.language = 'python';
          await waitForHighlight(python);
          javascript.language = 'javascript';
          await waitForHighlight(javascript);
        }
        await loadInOrder();
      </script>
      `
    );

    expect(report.payload.javascript.requests['javascript-parser.js']?.kb).toBeLessThan(48);
    expect(report.payload.javascript.requests['markdown-parser.js']?.kb).toBeLessThan(34);
    expect(report.payload.javascript.kb).toBeLessThan(140);
  });

  test('keeps combined language loading within budget with standalone languages loaded first', async () => {
    const report = await lighthouseRunner.getReport(
      'languages-standalone-first',
      /* html */ `
      <nve-code-block id="python"><template>print(42)</template></nve-code-block>
      <nve-code-block id="javascript"><template>const answer = 42;</template></nve-code-block>
      <nve-code-block id="markdown"><template># Example</template></nve-code-block>
      <script type="module">
        import '@nvidia-elements/code/languages/python.js';
        import '@nvidia-elements/code/languages/javascript.js';
        import '@nvidia-elements/code/languages/markdown.js';
        import '@nvidia-elements/code/code-block/define.js';
        async function waitForHighlight(element) {
          const deadline = performance.now() + 5000;
          while (performance.now() < deadline) {
            const highlighted = [...CSS.highlights.values()].some(highlight =>
              [...highlight].some(range => element.shadowRoot?.contains(range.startContainer))
            );
            if (highlighted) return;
            await new Promise(resolve => setTimeout(resolve, 10));
          }
          throw new Error('Language highlighting did not become available');
        }
        async function loadInOrder() {
          const python = document.querySelector('#python');
          const javascript = document.querySelector('#javascript');
          const markdown = document.querySelector('#markdown');
          python.language = 'python';
          await waitForHighlight(python);
          javascript.language = 'javascript';
          await waitForHighlight(javascript);
          markdown.language = 'markdown';
          await waitForHighlight(markdown);
        }
        await loadInOrder();
      </script>
      `
    );

    expect(report.payload.javascript.requests['javascript-parser.js']?.kb).toBeLessThan(48);
    expect(report.payload.javascript.requests['markdown-parser.js']?.kb).toBeLessThan(34);
    expect(report.payload.javascript.kb).toBeLessThan(140);
  });
});
