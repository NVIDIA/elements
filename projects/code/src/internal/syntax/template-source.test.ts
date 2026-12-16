// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser as script } from '@lezer/javascript';
import { describe, expect, it } from 'vitest';

import { readTaggedTemplate } from './template-source.js';

function template(source: string) {
  const node = script.parse(source).topNode.firstChild?.firstChild;
  if (!node) throw new Error('Missing expression');
  return readTaggedTemplate(node, { read: (from, to) => source.slice(from, to) });
}

describe('template source interpretation', () => {
  it('recognizes the supported bare template tags', () => {
    expect(template('html`<p>Ready</p>`')?.language).toBe('html');
    expect(template('css`p { color: red; }`')?.language).toBe('css');
    expect(template('sql`select 1`')).toBeUndefined();
    expect(template('foo.html`<p>Ready</p>`')).toBeUndefined();
    expect(template('`<p>Ready</p>`')).toBeUndefined();
  });

  it('retains original source coordinates for literal regions around substitutions', () => {
    const source = 'html`${first}<p>${content}</p>${last}`';
    const parsed = template(source);
    const literals = parsed?.ranges.map(({ from, to }) => source.slice(from, to));

    expect(literals).toEqual(['<p>', '</p>']);
    expect(parsed?.ranges).toEqual([
      { from: source.indexOf('<p>'), to: source.indexOf('<p>') + 3 },
      { from: source.indexOf('</p>'), to: source.indexOf('</p>') + 4 }
    ]);
  });

  it('retains escaped template delimiters at their original source positions', () => {
    const source = 'html`<script>const view = html\\`<p>\\${name}</p>\\`;</script>`';
    const parsed = template(source);
    const literals = parsed?.ranges.map(({ from, to }) => source.slice(from, to));

    expect(literals).toEqual(['<script>const view = html', '`<p>', '${name}</p>', '`;</script>']);
    expect(parsed?.ranges[1]?.from).toBe(source.indexOf('\\`') + 1);
    expect(parsed?.ranges[2]?.from).toBe(source.indexOf('\\$') + 1);
  });
});
