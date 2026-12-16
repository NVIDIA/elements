// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { syntaxRanges } from '../highlight/syntax.js';
import { parser } from './tsx-parser.js';

describe('tsx syntax', () => {
  it('retains template nesting while adding JSX to TypeScript', () => {
    const source = 'const page = <Card>{html`<p>${answer as number}</p>`}</Card>;';
    const tokens = syntaxRanges(parser.parse(source)).map(([from, to, category]) => [source.slice(from, to), category]);

    expect(tokens).toContainEqual(['Card', 'tag']);
    expect(tokens).toContainEqual(['p', 'tag']);
    expect(tokens).toContainEqual(['answer', 'variable']);
    expect(tokens).toContainEqual(['as', 'keyword']);
    expect(tokens).toContainEqual(['number', 'type']);
  });
});
