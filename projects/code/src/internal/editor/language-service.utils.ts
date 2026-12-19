// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CodeLanguageService, CodeLanguageServiceContext, CodeOutlineItem } from './types.js';

/** Converts standard language symbols only at the companion presentation boundary. */
export async function requestLanguageServiceOutline(
  service: CodeLanguageService,
  context: CodeLanguageServiceContext
): Promise<readonly CodeOutlineItem[]> {
  const { snapshot, signal } = context;
  if (!service.documentSymbols || signal.aborted) return [];
  const requested = service.documentSymbols({ textDocument: { uri: snapshot.uri } }, context);
  const [symbols, { documentSymbols }, { Text }] = await Promise.all([
    requested,
    import('../lsp/symbols.js'),
    import('@codemirror/state')
  ]);
  if (signal.aborted) return [];
  return documentSymbols(snapshot.uri, Text.of(snapshot.text.split('\n')), symbols);
}
