// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { replacementEdits } from './text-replacement.js';

describe('text replacement edits', () => {
  it('produces no edits for unchanged text', () => {
    expect(replacementEdits('abc', 'abc')).toEqual([]);
  });

  it('produces no edits for an unchanged empty document', () => {
    expect(replacementEdits('', '')).toEqual([]);
  });

  it('appends text after the unchanged prefix', () => {
    expect(replacementEdits('abc', 'abcZ')).toEqual([{ from: 3, to: 3, insert: 'Z' }]);
  });

  it('prepends text before the unchanged suffix', () => {
    expect(replacementEdits('abc', 'Zabc')).toEqual([{ from: 0, to: 0, insert: 'Z' }]);
  });

  it('inserts text between an unchanged prefix and suffix', () => {
    expect(replacementEdits('abc', 'aXbc')).toEqual([{ from: 1, to: 1, insert: 'X' }]);
  });

  it('deletes text between an unchanged prefix and suffix', () => {
    expect(replacementEdits('aXbc', 'abc')).toEqual([{ from: 1, to: 2, insert: '' }]);
  });

  it('replaces only the changed middle span', () => {
    expect(replacementEdits('before-middle-after', 'before-new-after')).toEqual([{ from: 7, to: 13, insert: 'new' }]);
  });

  it('replaces the complete document when no text matches', () => {
    expect(replacementEdits('abc', 'xyz')).toEqual([{ from: 0, to: 3, insert: 'xyz' }]);
  });

  it('inserts the first text into an empty document', () => {
    expect(replacementEdits('', 'abc')).toEqual([{ from: 0, to: 0, insert: 'abc' }]);
  });

  it('removes the complete document', () => {
    expect(replacementEdits('abc', '')).toEqual([{ from: 0, to: 3, insert: '' }]);
  });

  it('keeps the longest prefix when repeated characters match', () => {
    expect(replacementEdits('aaaa', 'aaa')).toEqual([{ from: 3, to: 4, insert: '' }]);
  });

  it('uses UTF-16 coordinates after an astral character', () => {
    expect(replacementEdits('a😀b', 'a😀Xb')).toEqual([{ from: 3, to: 3, insert: 'X' }]);
  });

  it('removes an astral character as two UTF-16 units', () => {
    expect(replacementEdits('a😀b', 'ab')).toEqual([{ from: 1, to: 3, insert: '' }]);
  });

  it('preserves CRLF separators around a replacement', () => {
    expect(replacementEdits('a\r\nb\r\n', 'a\r\nB\r\n')).toEqual([{ from: 3, to: 4, insert: 'B' }]);
  });

  it('appends a complete CRLF separator', () => {
    expect(replacementEdits('a\r\nb', 'a\r\nb\r\n')).toEqual([{ from: 4, to: 4, insert: '\r\n' }]);
  });
});
