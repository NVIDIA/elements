// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { TextEdit } from './types.js';

/** Replaces only the changed span, preserving matching UTF-16 prefixes and suffixes. */
export function replacementEdits(before: string, after: string): readonly TextEdit[] {
  if (before === after) return [];
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let to = before.length;
  let end = after.length;
  while (to > from && end > from && before[to - 1] === after[end - 1]) {
    to--;
    end--;
  }
  return [{ from, to, insert: after.slice(from, end) }];
}
