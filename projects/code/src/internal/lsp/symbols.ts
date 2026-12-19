// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Text } from '@codemirror/state';
import type { DocumentSymbol, SymbolInformation } from 'vscode-languageserver-protocol';
import type { CodeOutlineItem, CodeOutlineKind } from '../editor/types.js';
import { fromRange } from './positions.js';

const kinds: readonly CodeOutlineKind[] = [
  'file',
  'module',
  'namespace',
  'package',
  'class',
  'method',
  'property',
  'field',
  'constructor',
  'enum',
  'interface',
  'function',
  'variable',
  'constant',
  'string',
  'number',
  'boolean',
  'array',
  'object',
  'key',
  'null',
  'enum-member',
  'struct',
  'event',
  'operator',
  'type-parameter'
];

type Symbol = DocumentSymbol | SymbolInformation;

/**
 * Preserves symbol hierarchy and navigation ranges with best-effort resource-scoped keys.
 * LSP document symbols do not provide persistent identity across edits.
 */
export function documentSymbols(
  uri: string,
  doc: Text,
  symbols: readonly DocumentSymbol[] | readonly SymbolInformation[] | null
): readonly CodeOutlineItem[] {
  const visit = (entries: readonly Symbol[], parent: readonly string[]): readonly CodeOutlineItem[] => {
    const counts = new Map<string, number>();
    return entries.flatMap(symbol => {
      const semantic = JSON.stringify([symbol.kind, symbol.name]);
      const ordinal = counts.get(semantic) ?? 0;
      counts.set(semantic, ordinal + 1);
      const path = [...parent, JSON.stringify([symbol.kind, symbol.name, ordinal])];
      const id = JSON.stringify([uri, ...path]);
      const kind = kinds[symbol.kind - 1];
      if ('location' in symbol) return flatSymbol(symbol, { uri, doc, id, kind });
      const children = visit(symbol.children ?? [], path);
      const range = fromRange(doc, symbol.range);
      const selection = fromRange(doc, symbol.selectionRange);
      if (!range || !selection || selection.from < range.from || selection.to > range.to) return children;
      return [
        {
          id,
          label: symbol.name,
          kind,
          detail: symbol.detail,
          ...selection,
          range,
          children
        }
      ];
    });
  };
  return visit(symbols ?? [], []);
}

function flatSymbol(
  symbol: SymbolInformation,
  { uri, doc, id, kind }: { uri: string; doc: Text; id: string; kind: CodeOutlineKind | undefined }
): readonly CodeOutlineItem[] {
  if (symbol.location.uri !== uri) return [];
  const range = fromRange(doc, symbol.location.range);
  return range ? [{ id, label: symbol.name, kind, detail: symbol.containerName, ...range, range }] : [];
}
