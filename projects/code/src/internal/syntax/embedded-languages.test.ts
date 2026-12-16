// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { IterMode, NodeProp, type Parser } from '@lezer/common';
import { parser as css } from '@lezer/css';
import { describe, expect, it } from 'vitest';

import { parser as html } from './html-parser.js';
import { parser as javascript } from './javascript-parser.js';

function embeddedParsers(parser: Parser, source: string) {
  const cursor = parser.parse(source).cursor(IterMode.IgnoreMounts);
  const parsers: Parser[] = [];
  do {
    const mounted = cursor.tree?.prop(NodeProp.mounted);
    if (mounted) parsers.push(mounted.parser);
  } while (cursor.next());
  return parsers;
}

describe('HTML and JavaScript composition', () => {
  it('uses the standalone CSS parser inside HTML', () => {
    expect(embeddedParsers(html, '<style>a { color: red; }</style>')).toContain(css);
  });

  it('uses the same configured JavaScript parser in HTML and standalone syntax', () => {
    expect(embeddedParsers(html, '<script>const answer = 42;</script>')).toContain(javascript);
  });
});
