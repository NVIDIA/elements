// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { CodeBlock } from '@nvidia-elements/code/code-block';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/code/code-block/define.js';

describe(CodeBlock.metadata.tag, () => {
  it('should render its shadow root and preserve source and actions', async () => {
    const result = await ssrRunner.render(html`
      <nve-code-block>
        <nve-code-block-header
          ><span slot="prefix">Shell</span>Install<button slot="suffix">Copy</button></nve-code-block-header
        >
        <pre><code nve-text="code">echo hello</code></pre>
        <nve-code-block-footer
          ><span slot="prefix">Status</span>Ready<button slot="suffix">Run</button></nve-code-block-footer
        >
        <button slot="actions">Copy code</button>
      </nve-code-block>
    `);

    expect(result).toContain('shadowroot="open"');
    expect(result).toContain('nve-code-block');
    expect(result).toContain('slot="header"');
    expect(result).toContain('slot="footer"');
    expect(result).toContain('<span slot="prefix">Shell</span>');
    expect(result).toContain('<button slot="suffix">Run</button>');
    expect(result).toContain('class="source"');
    expect(result).toContain('<pre><code nve-text="code">echo hello</code></pre>');
    expect(result).toContain('<button slot="actions">Copy code</button>');
  });

  it('should render escaped source in separate text chunks', async () => {
    const commentStart = `/* ${'a'.repeat(4_096)} `;
    const tail = 'comment ends here */\nconst tail = 42;';
    const source = `${commentStart}<tag>&\n${tail}`;
    const result = await ssrRunner.render(html`<nve-code-block .code=${source}></nve-code-block>`);

    const renderedCode = result.match(/<code\b[^>]*>([\s\S]*?)<\/code>/)?.[1];
    const chunks = renderedCode?.split(/<!--[\s\S]*?-->/).filter(Boolean);
    expect(chunks).toEqual([`${commentStart}&lt;tag&gt;&amp;\n`, tail]);
    expect(result).not.toContain('data-line=');
  });
});
