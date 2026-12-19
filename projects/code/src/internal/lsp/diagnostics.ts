// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Diagnostic, Range } from 'vscode-languageserver-protocol';
import type { CodeDiagnostic } from '../resources/types.js';

/** Projects protocol metadata without owning coordinate resolution, requests, or publication. */
export function projectDiagnostics(
  items: readonly Diagnostic[],
  resolveRange: (range: Range) => { readonly from: number; readonly to: number } | null,
  idPrefix: readonly string[] = []
): CodeDiagnostic[] {
  const diagnostics: CodeDiagnostic[] = [];
  for (const item of items) {
    const range = resolveRange(item.range);
    const severity = severityName(item.severity);
    if (!range || !severity) continue;
    diagnostics.push({
      id: JSON.stringify([...idPrefix, range.from, range.to, item.source, item.code, item.message]),
      ...range,
      severity,
      message: typeof item.message === 'string' ? item.message : item.message.value,
      source: item.source,
      code: item.code,
      codeDescription: item.codeDescription,
      location: sourceLocation(item.range),
      relatedInformation: item.relatedInformation?.map(value => ({
        uri: value.location.uri,
        message: value.message,
        location: sourceLocation(value.location.range)
      }))
    });
  }
  return diagnostics;
}

function sourceLocation(range: Range) {
  return {
    line: range.start.line + 1,
    column: range.start.character + 1,
    endLine: range.end.line + 1,
    endColumn: range.end.character + 1
  };
}

function severityName(value: Diagnostic['severity']): CodeDiagnostic['severity'] | undefined {
  switch (value) {
    case undefined:
    case 1:
      return 'error';
    case 2:
      return 'warning';
    case 3:
      return 'information';
    case 4:
      return 'hint';
    default:
      return undefined;
  }
}
