// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { fromPosition, fromRange, toPosition } from './positions.js';

describe('LSP UTF-16 positions', () => {
  const doc = Text.of('a😀\r\nβ\n'.split('\n'));

  it('round trips the document start', () => {
    expect(toPosition(doc, 0)).toEqual({ line: 0, character: 0 });
    expect(fromPosition(doc, { line: 0, character: 0 })).toBe(0);
  });

  it('round trips the start of an astral character', () => {
    expect(toPosition(doc, 1)).toEqual({ line: 0, character: 1 });
    expect(fromPosition(doc, { line: 0, character: 1 })).toBe(1);
  });

  it('preserves a UTF-16 offset inside an astral character', () => {
    expect(toPosition(doc, 2)).toEqual({ line: 0, character: 2 });
    expect(fromPosition(doc, { line: 0, character: 2 })).toBe(2);
  });

  it('round trips the position before a CRLF separator', () => {
    expect(toPosition(doc, 3)).toEqual({ line: 0, character: 3 });
    expect(fromPosition(doc, { line: 0, character: 3 })).toBe(3);
  });

  it('round trips the first position after a CRLF separator', () => {
    expect(toPosition(doc, 5)).toEqual({ line: 1, character: 0 });
    expect(fromPosition(doc, { line: 1, character: 0 })).toBe(5);
  });

  it('round trips the end of a non-ASCII line', () => {
    expect(toPosition(doc, 6)).toEqual({ line: 1, character: 1 });
    expect(fromPosition(doc, { line: 1, character: 1 })).toBe(6);
  });

  it('round trips the final empty line', () => {
    expect(toPosition(doc, 7)).toEqual({ line: 2, character: 0 });
    expect(fromPosition(doc, { line: 2, character: 0 })).toBe(7);
  });

  it('rejects a negative offset', () => {
    expect(toPosition(doc, -1)).toBeNull();
  });

  it('rejects a fractional offset', () => {
    expect(toPosition(doc, 0.5)).toBeNull();
  });

  it('rejects a NaN offset', () => {
    expect(toPosition(doc, NaN)).toBeNull();
  });

  it('rejects an infinite offset', () => {
    expect(toPosition(doc, Infinity)).toBeNull();
  });

  it('rejects a negative infinite offset', () => {
    expect(toPosition(doc, -Infinity)).toBeNull();
  });

  it('rejects an offset outside the safe integer range', () => {
    expect(toPosition(doc, Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });

  it('rejects an offset past the document end', () => {
    expect(toPosition(doc, 8)).toBeNull();
  });

  it('rejects a negative line number', () => {
    expect(fromPosition(doc, { line: -1, character: 0 })).toBeNull();
  });

  it('rejects a fractional line number', () => {
    expect(fromPosition(doc, { line: 0.5, character: 0 })).toBeNull();
  });

  it('rejects a NaN line number', () => {
    expect(fromPosition(doc, { line: NaN, character: 0 })).toBeNull();
  });

  it('rejects an infinite line number', () => {
    expect(fromPosition(doc, { line: Infinity, character: 0 })).toBeNull();
  });

  it('rejects a line number outside the safe integer range', () => {
    expect(fromPosition(doc, { line: Number.MAX_SAFE_INTEGER + 1, character: 0 })).toBeNull();
  });

  it('rejects a line number past the final line', () => {
    expect(fromPosition(doc, { line: 3, character: 0 })).toBeNull();
  });

  it('rejects a negative character position', () => {
    expect(fromPosition(doc, { line: 0, character: -1 })).toBeNull();
  });

  it('rejects a fractional character position', () => {
    expect(fromPosition(doc, { line: 0, character: 0.5 })).toBeNull();
  });

  it('rejects a NaN character position', () => {
    expect(fromPosition(doc, { line: 0, character: NaN })).toBeNull();
  });

  it('rejects an infinite character position', () => {
    expect(fromPosition(doc, { line: 0, character: Infinity })).toBeNull();
  });

  it('rejects a character position inside a CRLF separator', () => {
    expect(fromPosition(doc, { line: 0, character: 4 })).toBeNull();
  });

  it('rejects a character position past the second line', () => {
    expect(fromPosition(doc, { line: 1, character: 2 })).toBeNull();
  });

  it('rejects a character position past the final empty line', () => {
    expect(fromPosition(doc, { line: 2, character: 1 })).toBeNull();
  });

  it('excludes the interior of a CRLF delimiter while preserving raw offsets on later lines', () => {
    expect(toPosition(doc, 4)).toBeNull();
    expect(fromRange(doc, { start: { line: 0, character: 3 }, end: { line: 1, character: 1 } })).toEqual({
      from: 3,
      to: 6
    });
  });

  it('round trips the only position in an empty document', () => {
    const empty = Text.of(['']);
    expect(toPosition(empty, 0)).toEqual({ line: 0, character: 0 });
    expect(fromPosition(empty, { line: 0, character: 0 })).toBe(0);
  });

  it('keeps LF-only line boundaries in raw UTF-16 coordinates', () => {
    const lfDocument = Text.of(['one', 'two']);
    expect(toPosition(lfDocument, 3)).toEqual({ line: 0, character: 3 });
    expect(fromPosition(lfDocument, { line: 1, character: 0 })).toBe(4);
  });

  it('treats a final carriage return as literal source text', () => {
    const trailingDocument = Text.of(['one\r']);
    expect(toPosition(trailingDocument, 4)).toEqual({ line: 0, character: 4 });
  });

  it('accepts an empty range', () => {
    expect(fromRange(doc, { start: { line: 1, character: 1 }, end: { line: 1, character: 1 } })).toEqual({
      from: 6,
      to: 6
    });
  });

  it('rejects a reversed range', () => {
    expect(fromRange(doc, { start: { line: 1, character: 0 }, end: { line: 0, character: 1 } })).toBeNull();
  });

  it('rejects a range with an invalid character position', () => {
    expect(fromRange(doc, { start: { line: 0, character: 4 }, end: { line: 1, character: 1 } })).toBeNull();
  });
});
