// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { syntaxRanges } from '../highlight/syntax.js';
import { parser } from './typescript-parser.js';

describe('typescript syntax', () => {
  it('retains nested HTML and CSS when deriving TypeScript', () => {
    const source = 'const page = html`<style>p { color: ${tone as string}; }</style>`;';
    const tokens = syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['style', 'tag']);
    expect(tokens).toContainEqual(['color', 'property']);
    expect(tokens).toContainEqual(['tone', 'variable']);
    expect(tokens).toContainEqual(['as', 'keyword']);
    expect(tokens).toContainEqual(['string', 'type']);
  });
});
