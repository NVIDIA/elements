// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { syntaxRanges } from '../highlight/syntax.js';
import { parser as markdown } from './markdown-parser.js';

describe('Markdown syntax implementation', () => {
  it('uses fence parsers with case-insensitive identifiers and info metadata', () => {
    const source = '```JSON title=example.json\n{"count":42}\n```';
    const ranges = syntaxRanges(markdown.parse(source));

    expect(ranges.map(([from, to, category]) => [source.slice(from, to), category])).toContainEqual(['42', 'number']);
  });

  it('renders unknown fence languages as plain text', () => {
    const source = '```unknown\n{"count":42}\n```';
    const ranges = syntaxRanges(markdown.parse(source));

    expect(ranges.some(([, , category]) => category === 'number')).toBe(false);
  });
});
