// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { beforeAll, describe, expect, it } from 'vitest';

import { loadParser } from '../languages/registry.js';
import { parseCodeTree, type ParsedCodeTree } from './parse.js';
import '@nvidia-elements/code/languages/json';
import '@nvidia-elements/code/languages/python';

beforeAll(() => Promise.all([loadParser('json'), loadParser('python')]));

function nodes(document: ParsedCodeTree) {
  const result: [name: string, from: number, to: number][] = [];
  document.tree?.iterate({
    enter: node => {
      result.push([node.name, node.from, node.to]);
    }
  });
  return result;
}

describe('source parsing', () => {
  it('preserves source when no parser is available', () => {
    expect(parseCodeTree('unregistered-source', 'unparsed { source }')).toEqual({ text: 'unparsed { source }' });
  });

  it('matches a fresh tree after an incremental source edit', () => {
    const original = parseCodeTree('json', '{"count":42}');
    const source = '{"count":123}';
    const updated = parseCodeTree('json', source, original);
    const fresh = parseCodeTree('json', source);

    expect(updated.text).toBe(source);
    expect(updated.parser).toBe(original.parser);
    expect(nodes(updated)).toEqual(nodes(fresh));
    expect(updated.fragments?.length).toBeGreaterThan(0);
  });

  it('uses the selected parser after a language change', () => {
    const previous = parseCodeTree('json', '{"count":42}');
    const updated = parseCodeTree('python', 'print(42)', previous);
    const fresh = parseCodeTree('python', 'print(42)');

    expect(updated.parser).not.toBe(previous.parser);
    expect(nodes(updated)).toEqual(nodes(fresh));
  });
});
