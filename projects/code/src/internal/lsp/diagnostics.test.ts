// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Diagnostic, Range } from 'vscode-languageserver-protocol';
import { describe, expect, it } from 'vitest';
import { projectDiagnostics } from './diagnostics.js';

const issue: Diagnostic = {
  range: { start: { line: 2, character: 1 }, end: { line: 2, character: 3 } },
  message: 'Unknown name',
  severity: 2,
  source: 'analyzer',
  code: 42,
  codeDescription: { href: 'https://example.com/42' },
  relatedInformation: [
    {
      location: {
        uri: 'file:///definition.ts',
        range: { start: { line: 3, character: 4 }, end: { line: 3, character: 8 } }
      },
      message: 'Declared here'
    }
  ]
};
const resolveRange = (_range: Range) => ({ from: 9, to: 11 });

describe('protocol diagnostic records', () => {
  it('preserves field and resource identity policies while sharing metadata conversion', () => {
    const [field] = projectDiagnostics([issue], resolveRange);
    const [resource] = projectDiagnostics([issue], resolveRange, ['file:///main.ts']);
    expect(field).toEqual({
      id: JSON.stringify([9, 11, 'analyzer', 42, 'Unknown name']),
      from: 9,
      to: 11,
      severity: 'warning',
      message: 'Unknown name',
      source: 'analyzer',
      code: 42,
      codeDescription: { href: 'https://example.com/42' },
      location: { line: 3, column: 2, endLine: 3, endColumn: 4 },
      relatedInformation: [
        {
          uri: 'file:///definition.ts',
          message: 'Declared here',
          location: { line: 4, column: 5, endLine: 4, endColumn: 9 }
        }
      ]
    });
    expect(resource).toEqual({
      ...field,
      id: JSON.stringify(['file:///main.ts', 9, 11, 'analyzer', 42, 'Unknown name'])
    });
  });

  it('uses the protocol default severity and omits unknown severities or unresolved ranges', () => {
    const severities = [undefined, 1, 2, 3, 4] as const;
    const records = projectDiagnostics(
      severities.map(severity => ({ ...issue, severity })),
      resolveRange
    );
    expect(records.map(value => value.severity)).toEqual(['error', 'error', 'warning', 'information', 'hint']);
    // A server may send a severity outside the protocol's typed values.
    expect(projectDiagnostics([{ ...issue, severity: 99 as Diagnostic['severity'] }], resolveRange)).toEqual([]);
    expect(projectDiagnostics([issue], () => null)).toEqual([]);
    expect(projectDiagnostics([], resolveRange)).toEqual([]);
  });

  it('retains markup text without changing protocol records or using rendered text as identity', () => {
    const rich: Diagnostic = Object.freeze({
      ...issue,
      message: Object.freeze({ kind: 'markdown', value: '**Unknown name**' }),
      relatedInformation: undefined
    });
    const [record] = projectDiagnostics([rich], resolveRange);
    expect(record?.message).toBe('**Unknown name**');
    expect(record?.id).toBe(JSON.stringify([9, 11, 'analyzer', 42, rich.message]));
    expect(record?.relatedInformation).toBeUndefined();
    expect(rich.message).toEqual({ kind: 'markdown', value: '**Unknown name**' });
  });
});
