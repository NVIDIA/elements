// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CodeBlock } from '@nvidia-elements/code/code-block';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
// eslint-disable-next-line no-restricted-imports -- Verify the emitted bundle rather than the source entrypoint.
import '../dist/bundles/index.js';

describe('cdn bundle', () => {
  let fixture: HTMLElement;
  let element: CodeBlock;

  function highlightedTokens(category: string, source: string) {
    const code = element.shadowRoot?.querySelector('code');
    const ranges = [...(CSS.highlights.get(`nve-code-${category}`) ?? [])];

    return ranges
      .filter(range => code?.contains(range.startContainer))
      .map(range => source.slice(range.startOffset, range.endOffset));
  }

  beforeEach(async () => {
    fixture = await createFixture(html`<nve-code-block></nve-code-block>`);
    const control = fixture.querySelector('nve-code-block');
    if (!control) throw new Error('Missing codeblock fixture');
    element = control;
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should register bundled custom elements', () => {
    for (const tag of [
      'nve-code-block',
      'nve-codeblock',
      'nve-code-block-header',
      'nve-code-block-footer',
      'nve-code-textarea'
    ]) {
      expect(customElements.get(tag)).toBeDefined();
    }
  });

  it('highlights CSS properties with the bundled parser', async () => {
    const source = '.panel { color: red; }';
    element.language = 'css';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('property', source)).toContain('color');
  });

  it('highlights Go keywords with the bundled parser', async () => {
    const source = 'package main\nfunc run() {}';
    element.language = 'go';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('keyword', source)).toContain('func');
  });

  it('highlights HTML tags with the bundled parser', async () => {
    const source = '<article>Ready</article>';
    element.language = 'html';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('article');
  });

  it('highlights JavaScript keywords with the bundled parser', async () => {
    const source = 'const count = 42;';
    element.language = 'javascript';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('keyword', source)).toContain('const');
  });

  it('highlights JSON numbers with the bundled parser', async () => {
    const source = '{"count":42}';
    element.language = 'json';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('number', source)).toContain('42');
  });

  it('highlights Markdown headings with the bundled parser', async () => {
    const source = '# Ready';
    element.language = 'markdown';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('meta', source)).toContain('#');
  });

  it('highlights Python function names with the bundled parser', async () => {
    const source = 'def greet(): return "Hello"';
    element.language = 'python';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('function', source)).toContain('greet');
  });

  it('highlights TSX tags with the bundled parser', async () => {
    const source = 'const card = <Card />;';
    element.language = 'tsx';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('Card');
  });

  it('highlights TypeScript types with the bundled parser', async () => {
    const source = 'const count: number = 42;';
    element.language = 'typescript';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('type', source)).toContain('number');
  });

  it('highlights XML tags with the bundled parser', async () => {
    const source = '<status />';
    element.language = 'xml';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('tag', source)).toContain('status');
  });

  it('highlights YAML properties with the bundled parser', async () => {
    const source = 'status: ready';
    element.language = 'yaml';
    element.code = source;

    await elementIsStable(element);

    await expect.poll(() => highlightedTokens('property', source)).toContain('status');
  });
});
