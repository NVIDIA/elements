// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Text } from '@codemirror/state';
import type { DocumentSymbol, SymbolInformation } from 'vscode-languageserver-protocol';
import { describe, expect, it } from 'vitest';
import { documentSymbols } from './symbols.js';

describe('LSP document symbols', () => {
  const uri = 'file:///main.ts';
  const doc = Text.of('class A {\r\n  method😀() {}\r\n}'.split('\n'));
  const method: DocumentSymbol = {
    name: 'method😀',
    kind: 6,
    range: { start: { line: 1, character: 2 }, end: { line: 1, character: 15 } },
    selectionRange: { start: { line: 1, character: 2 }, end: { line: 1, character: 10 } }
  };
  const root: DocumentSymbol = {
    name: 'A',
    kind: 5,
    range: { start: { line: 0, character: 0 }, end: { line: 2, character: 1 } },
    selectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } },
    children: [method]
  };

  it('preserves hierarchical symbols, kinds, enclosing ranges and navigation selections', () => {
    const items = documentSymbols(uri, doc, [root]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ label: 'A', kind: 'class', from: 6, to: 7, range: { from: 0, to: doc.length } });
    const child = items[0]?.children?.[0];
    expect(child).toMatchObject({ label: 'method😀', kind: 'method', from: 13, to: 21 });
    expect(doc.sliceString(child?.from ?? 0, child?.to ?? 0)).toBe('method😀');
    expect(child?.id).not.toBe(items[0]?.id);
  });

  it('derives resource-scoped keys from symbol names rather than offsets', () => {
    const first = documentSymbols(uri, doc, [root]);
    expect(documentSymbols(uri, doc, [{ ...root }])).toEqual(first);
    expect(documentSymbols('file:///another.ts', doc, [root])[0]?.id).not.toBe(first[0]?.id);
    expect(documentSymbols(uri, doc, [{ ...root, name: 'Renamed' }])[0]?.id).not.toBe(first[0]?.id);
    const shifted = { ...root, selectionRange: { start: { line: 0, character: 7 }, end: { line: 0, character: 8 } } };
    expect(documentSymbols(uri, doc, [shifted])[0]?.id).toBe(first[0]?.id);
  });

  it('normalizes flat SymbolInformation and excludes another document URI', () => {
    const symbols: SymbolInformation[] = [
      { name: 'method😀', kind: 6, location: { uri, range: method.selectionRange } },
      { name: 'foreign', kind: 5, location: { uri: 'file:///other.ts', range: root.selectionRange } }
    ];
    const items = documentSymbols(uri, doc, symbols);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ label: 'method😀', from: 13, to: 21 });
  });

  it('drops invalid symbol ranges while retaining valid children of an invalid parent', () => {
    const invalid: DocumentSymbol[] = [
      { ...method, range: { start: { line: -1, character: 0 }, end: { line: 1, character: 15 } } },
      { ...method, selectionRange: { start: { line: 1, character: 2 }, end: { line: 1, character: 99 } } },
      { ...method, selectionRange: root.selectionRange },
      { ...root, selectionRange: { start: { line: 0, character: 9 }, end: { line: 0, character: 1 } } }
    ];
    expect(documentSymbols(uri, doc, invalid).map(item => item.label)).toEqual(['method😀']);
  });

  it('drops invalid flat ranges and accepts null or empty responses', () => {
    expect(
      documentSymbols(uri, doc, [
        {
          name: 'invalid',
          kind: 6,
          location: { uri, range: { start: { line: 1, character: 2.5 }, end: { line: 1, character: 10 } } }
        }
      ])
    ).toEqual([]);
    expect(documentSymbols(uri, doc, null)).toEqual([]);
    expect(documentSymbols(uri, doc, [])).toEqual([]);
  });
});
