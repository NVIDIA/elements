// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Line, Text } from '@codemirror/state';
import type { Position, Range } from 'vscode-languageserver-protocol';

/** Converts a raw UTF-16 offset, excluding positions inside a CRLF delimiter. */
export function toPosition(doc: Text, offset: number): Position | null {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > doc.length) return null;
  const line = doc.lineAt(offset);
  const character = offset - line.from;
  return character <= contentLength(doc, line) ? { line: line.number - 1, character } : null;
}

/** Rejects invalid server positions rather than moving them into another line. */
export function fromPosition(doc: Text, position: Position): number | null {
  if (
    !position ||
    !Number.isSafeInteger(position.line) ||
    !Number.isSafeInteger(position.character) ||
    position.line < 0 ||
    position.line >= doc.lines ||
    position.character < 0
  )
    return null;
  const line = doc.line(position.line + 1);
  return position.character <= contentLength(doc, line) ? line.from + position.character : null;
}

/** Converts an ordered LSP range into the existing half-open UTF-16 range contract. */
export function fromRange(doc: Text, range: Range): { readonly from: number; readonly to: number } | null {
  if (!range) return null;
  const from = fromPosition(doc, range.start);
  const to = fromPosition(doc, range.end);
  return from !== null && to !== null && to >= from ? { from, to } : null;
}

function contentLength(doc: Text, line: Line): number {
  return line.number < doc.lines && line.text.endsWith('\r') ? line.length - 1 : line.length;
}
