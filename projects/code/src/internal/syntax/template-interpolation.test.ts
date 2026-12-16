// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { TreeFragment } from '@lezer/common';
import { parser as script } from '@lezer/javascript';
import { describe, expect, it } from 'vitest';

import { bracketRanges, syntaxRanges } from '../highlight/syntax.js';
import { parser as javascript } from './javascript-parser.js';
import { parser as markdown } from './markdown-parser.js';

function tokens(source: string) {
  return syntaxRanges(javascript.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);
}

describe('template interpolation input', () => {
  it('preserves CSS declarations after dynamic property names', () => {
    const source = 'css`p { ${name}: ${value}; color: red; }`';
    const highlighted = tokens(source);

    expect(highlighted).toContainEqual(['color', 'property']);
    expect(highlighted).toContainEqual(['red', 'literal']);
    expect(highlighted).toContainEqual(['name', 'variable']);
    expect(highlighted).toContainEqual(['value', 'variable']);
  });

  it('preserves HTML attributes around dynamic values and attribute names', () => {
    const highlighted = tokens('html`<p class=${classes} data-${key}="value">${text}</p>`');

    expect(highlighted).toContainEqual(['class', 'attribute']);
    expect(highlighted).toContainEqual(['data-', 'attribute']);
    expect(highlighted).toContainEqual(['"value"', 'string']);
    expect(highlighted).toContainEqual(['classes', 'variable']);
    expect(highlighted).toContainEqual(['key', 'variable']);
    expect(highlighted).toContainEqual(['text', 'variable']);
  });

  it('retains CSS units, comments, strings, and URLs around interpolations', () => {
    const highlighted = tokens(
      'css`/* ${comment} */ p { width: ${size}px; height: 10${unit}; content: "${label}"; background: url(${url}); color: red; }`'
    );

    expect(highlighted).toContainEqual(['/* ', 'comment']);
    expect(highlighted).toContainEqual([' */', 'comment']);
    expect(highlighted).toContainEqual(['px', 'literal']);
    expect(highlighted).toContainEqual(['10', 'number']);
    expect(highlighted).toContainEqual(['content', 'property']);
    expect(highlighted).toContainEqual(['"', 'string']);
    expect(highlighted).toContainEqual(['url', 'literal']);
    expect(highlighted).toContainEqual(['color', 'property']);
    expect(highlighted).toContainEqual(['red', 'literal']);
    expect(highlighted).toContainEqual(['comment', 'variable']);
    expect(highlighted).toContainEqual(['size', 'variable']);
  });

  it('preserves quoted HTML attributes and leaves escaped interpolation text literal', () => {
    const attributes = tokens('html`<p title="${title}" class="active">ok</p>`');
    const escaped = tokens('css`p { content: "\\${name}"; color: red; }`');

    expect(attributes).toContainEqual(['title', 'attribute']);
    expect(attributes).toContainEqual(['title', 'variable']);
    expect(attributes).toContainEqual(['class', 'attribute']);
    expect(attributes).toContainEqual(['"active"', 'string']);
    expect(escaped).toContainEqual(['color', 'property']);
    expect(escaped).toContainEqual(['red', 'literal']);
    expect(escaped).not.toContainEqual(['name', 'variable']);
  });

  it('handles adjacent and multiline interpolations without hiding literal newlines', () => {
    const highlighted = tokens('css`p { ${first}${\nsecond}: ${value};\n color: red; }`');

    expect(highlighted).toContainEqual(['first', 'variable']);
    expect(highlighted).toContainEqual(['second', 'variable']);
    expect(highlighted).toContainEqual(['color', 'property']);
    expect(highlighted).toContainEqual(['red', 'literal']);
  });

  it('preserves declarations after interpolations that span several input chunks', () => {
    const highlighted = tokens('css`p { ${' + 'name'.repeat(400) + '}: ${value}; color: red; }`');

    expect(highlighted).toContainEqual(['color', 'property']);
    expect(highlighted).toContainEqual(['red', 'literal']);
  });

  it('retains nested HTML, script, and CSS highlighting inside Markdown fences', () => {
    const source = 'html`<script>const style = css\\`p { ${name}: ${value}; color: red; }\\`;</script>`';
    const fenced = '```javascript\n' + source + '\n```';
    const standalone = tokens(source);
    const embedded = syntaxRanges(markdown.parse(fenced))
      .filter(([, , category]) => category !== 'meta')
      .map(([from, to, category]) => [fenced.slice(from, to), category]);

    expect(standalone).toContainEqual(['script', 'tag']);
    expect(standalone).toContainEqual(['const', 'keyword']);
    expect(standalone).toContainEqual(['color', 'property']);
    expect(standalone).toContainEqual(['red', 'literal']);
    expect(standalone).toContainEqual(['name', 'variable']);
    expect(embedded).toEqual(standalone);
  });

  it('preserves host-expression bracket ranges without inventing placeholder brackets', () => {
    const source = 'css`p { ${property({ names: [name] })}: ${value}; color: red; }`';
    const from = source.indexOf('${');
    const to = source.indexOf(': ${value}');
    const hostBrackets = bracketRanges(script.parse(source), 'shared').filter(([start]) => start >= from && start < to);
    const nestedBrackets = bracketRanges(javascript.parse(source), 'shared').filter(
      ([start]) => start >= from && start < to
    );

    expect(hostBrackets.length).toBeGreaterThan(0);
    expect(nestedBrackets).toEqual(hostBrackets);
  });

  it('matches fresh highlighting and brackets after interpolation and literal edits', () => {
    let source = 'const before = "' + 'a'.repeat(200) + '";\ncss`p { ${name}: ${value}; color: red; }`\n';
    let tree = javascript.parse(source);

    const edits: [string, string][] = [
      ['name', 'longerName'],
      ['value', 'lookup({ names: [item] })'],
      ['color: red', 'color: blue'],
      ['${longerName}', 'background'],
      ['background', '${kind}']
    ];
    for (const [before, after] of edits) {
      const from = source.indexOf(before);
      const next = source.slice(0, from) + after + source.slice(from + before.length);
      const fragments = TreeFragment.applyChanges(TreeFragment.addTree(tree), [
        { fromA: from, toA: from + before.length, fromB: from, toB: from + after.length }
      ]);
      const incremental = javascript.parse(next, fragments);
      const fresh = javascript.parse(next);

      expect(syntaxRanges(incremental)).toEqual(syntaxRanges(fresh));
      expect(bracketRanges(incremental, 'shared')).toEqual(bracketRanges(fresh, 'shared'));
      expect(
        syntaxRanges(incremental).map(([start, end, category]) => [next.slice(start, end), category])
      ).toContainEqual(['color', 'property']);

      source = next;
      tree = incremental;
    }
  });
});
