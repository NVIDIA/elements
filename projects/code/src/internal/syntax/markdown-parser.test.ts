// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { IterMode, NodeProp, type Parser, type Tree } from '@lezer/common';
import { describe, expect, it } from 'vitest';

import { loadParser } from '../languages/registry.js';
import '@nvidia-elements/code/languages/markdown';
import '@nvidia-elements/code/languages/python';
import '@nvidia-elements/code/languages/javascript';
import '@nvidia-elements/code/languages/html';
import '@nvidia-elements/code/languages/css';
import '@nvidia-elements/code/languages/typescript';
import '@nvidia-elements/code/languages/tsx';
import '@nvidia-elements/code/languages/yaml';

function mountedParsers(tree: Tree): Parser[] {
  const cursor = tree.cursor(IterMode.IgnoreMounts);
  const parsers: Parser[] = [];
  do {
    const mounted = cursor.tree?.prop(NodeProp.mounted);
    if (mounted) parsers.push(mounted.parser, ...mountedParsers(mounted.tree));
  } while (cursor.next());
  return parsers;
}

function embeddedParsers(parser: Parser, source: string) {
  return mountedParsers(parser.parse(source));
}

describe('built-in language composition', () => {
  it('uses standalone Python syntax for Markdown fences', async () => {
    const [markdown, python] = await Promise.all([loadParser('markdown'), loadParser('python')]);

    expect(embeddedParsers(markdown!, '```python\nprint(42)\n```')).toContain(python);
  });

  it('uses the configured web parsers and their aliases in Markdown fences', async () => {
    const [markdown, javascript, html, css] = await Promise.all([
      loadParser('markdown'),
      loadParser('javascript'),
      loadParser('html'),
      loadParser('css')
    ]);

    expect(embeddedParsers(markdown!, '```js\nconst answer = 42;\n```')).toContain(javascript);
    expect(embeddedParsers(markdown!, '```html\n<p>Ready</p>\n```')).toContain(html);
    expect(embeddedParsers(markdown!, '```css\na { color: red; }\n```')).toContain(css);
  });

  it('uses standalone parsers for Markdown fence aliases and TSX', async () => {
    const [markdown, python, typescript, tsx, yaml] = await Promise.all([
      loadParser('markdown'),
      loadParser('python'),
      loadParser('typescript'),
      loadParser('tsx'),
      loadParser('yaml')
    ]);

    expect(embeddedParsers(markdown!, '```py\nprint(42)\n```')).toContain(python);
    expect(embeddedParsers(markdown!, '```ts\nconst count: number = 42;\n```')).toContain(typescript);
    expect(embeddedParsers(markdown!, '```tsx\nconst view = <Card />;\n```')).toContain(tsx);
    expect(embeddedParsers(markdown!, '```yml\nanswer: true\n```')).toContain(yaml);
  });

  it('reuses configured parsers through fenced HTML, scripts, templates, and styles', async () => {
    const [markdown, html, javascript, css] = await Promise.all([
      loadParser('markdown'),
      loadParser('html'),
      loadParser('javascript'),
      loadParser('css')
    ]);
    const source = '```html\n<script>const view = html`<style>p { color: ${tone}; }</style>`;</script>\n```';
    const mounted = embeddedParsers(markdown!, source);

    expect(mounted).toContain(html);
    expect(mounted).toContain(javascript);
    expect(mounted).toContain(css);
  });
});
