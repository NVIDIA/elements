// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { requestLanguageServiceOutline } from './language-service.utils.js';
import type { CodeLanguageService } from './types.js';
import { MemoryCodeProvider } from '../../resources/memory-provider.js';

describe('local language service symbols', () => {
  it('preserves standard symbol hierarchy and rejects results after cancellation', async () => {
    const snapshot = { uri: 'memory:/main.ts', revision: 'one', text: 'class A {}', length: 10 };
    const abort = new AbortController();
    const context = { provider: new MemoryCodeProvider(), snapshot, signal: abort.signal };
    const service: CodeLanguageService = {
      documentSymbols: () => [
        {
          name: 'A',
          kind: 5,
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } },
          selectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }
        }
      ]
    };
    expect(await requestLanguageServiceOutline(service, context)).toMatchObject([{ label: 'A', from: 6, to: 7 }]);
    abort.abort();
    expect(await requestLanguageServiceOutline(service, context)).toEqual([]);
  });
});
