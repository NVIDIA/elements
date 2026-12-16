// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { TreeFragment } from '@lezer/common';
import { describe, expect, it } from 'vitest';

import { bracketRanges, syntaxRanges } from '../highlight/syntax.js';
import { parser } from './javascript-parser.js';
import { parser as markdown } from './markdown-parser.js';
import { parser as tsx } from './tsx-parser.js';
import { parser as typescript } from './typescript-parser.js';

describe('JavaScript syntax', () => {
  it('parses HTML templates with CSS and host substitutions', () => {
    const source = 'const view = html`<style>p { color: ${tone}; }</style>`;';
    const tokens = syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['const', 'keyword']);
    expect(tokens).toContainEqual(['style', 'tag']);
    expect(tokens).toContainEqual(['color', 'property']);
    expect(tokens).toContainEqual(['tone', 'variable']);
  });

  it('parses escaped inner HTML templates and preserves escape source positions', () => {
    const source = 'html`<script>const view = html\\`<p>\\${name}</p>\\`;</script>`';
    const ranges = syntaxRanges(parser.parse(source));
    const tokens = ranges.map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['p', 'tag']);
    expect(tokens).toContainEqual(['name', 'variable']);
    expect(tokens.filter(([, category]) => category === 'escape')).toEqual([
      ['\\', 'escape'],
      ['\\', 'escape'],
      ['\\', 'escape']
    ]);
    expect(ranges).toContainEqual([source.indexOf('<p>') + 1, source.indexOf('<p>') + 2, 'tag']);
    expect(ranges).toContainEqual([source.indexOf('name'), source.indexOf('name') + 4, 'variable']);
  });

  it('parses styles inside escaped templates in Markdown fences', () => {
    const source = 'html`<script>const view = html\\`<style>p { color: red; }</style>\\`;</script>`';
    const fenced = '```javascript\n' + source + '\n```';
    const offset = fenced.indexOf(source);
    const ranges = syntaxRanges(markdown.parse(fenced));
    const tokens = ranges.map(([from, to, category]) => [fenced.slice(from, to), category]);

    expect(tokens).toContainEqual(['style', 'tag']);
    expect(tokens).toContainEqual(['color', 'property']);
    expect(tokens).toContainEqual(['red', 'literal']);
    expect(ranges).toContainEqual([offset + source.indexOf('color'), offset + source.indexOf('color') + 5, 'property']);
  });

  it('retains escaped template nesting with TypeScript and JSX dialects', () => {
    const typed = 'const value: string = html`<script>const view = html\\`<p>hi</p>\\`;</script>`;';
    const typedTokens = syntaxRanges(typescript.parse(typed)).map(([from, to, category]) => [
      typed.slice(from, to),
      category
    ]);

    expect(typedTokens).toContainEqual(['string', 'type']);
    expect(typedTokens).toContainEqual(['p', 'tag']);

    const jsx = 'const page = <Card>{html`<script>const view = html\\`<p>hi</p>\\`;</script>`}</Card>;';
    const jsxTokens = syntaxRanges(tsx.parse(jsx)).map(([from, to, category]) => [jsx.slice(from, to), category]);

    expect(jsxTokens).toContainEqual(['Card', 'tag']);
    expect(jsxTokens).toContainEqual(['p', 'tag']);
  });

  it('retains ordinary JavaScript escape highlighting', () => {
    const source = 'const text = `line\\n`; const quoted = "\\u0070";';
    const tokens = syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['\\n', 'escape']);
    expect(tokens).toContainEqual(['\\u0070', 'escape']);
  });

  it('matches fresh highlighting and brackets after incremental edits to escaped nested templates', () => {
    let source =
      'const before = 1;\nhtml`<script>const view = html\\`<p>\\${name}</p>\\`;</script>`;\nconst after = 2;';
    let tree = parser.parse(source);

    const edits: [string, string][] = [
      ['name', 'username'],
      ['<p>', '<article>'],
      ['</p>', '</article>'],
      ['const before = 1;', 'const before = html`<b>Before</b>`;']
    ];
    for (const [find, replacement] of edits) {
      const from = source.indexOf(find);
      const updated = source.slice(0, from) + replacement + source.slice(from + find.length);
      const fragments = TreeFragment.applyChanges(TreeFragment.addTree(tree), [
        { fromA: from, toA: from + find.length, fromB: from, toB: from + replacement.length }
      ]);
      const incremental = parser.parse(updated, fragments);
      const fresh = parser.parse(updated);

      expect(syntaxRanges(incremental)).toEqual(syntaxRanges(fresh));
      expect(bracketRanges(incremental, 'shared')).toEqual(bracketRanges(fresh, 'shared'));

      source = updated;
      tree = incremental;
    }
  });
});
