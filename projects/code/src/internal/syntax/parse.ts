// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { TreeFragment, type Parser, type Tree } from '@lezer/common';

import { getParser } from '../languages/registry.js';

export interface ParsedCodeTree {
  text: string;
  parser?: Parser;
  tree?: Tree;
  fragments?: readonly TreeFragment[];
}

function changedRange(before: string, after: string) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return { fromA: start, toA: oldEnd, fromB: start, toB: newEnd };
}

export function parseCodeTree(language: string, text: string, previous?: ParsedCodeTree): ParsedCodeTree {
  const parser = getParser(language);
  if (!parser) return { text };
  const fragments =
    previous?.tree && previous.parser === parser && previous.text !== text
      ? TreeFragment.applyChanges(previous.fragments ?? TreeFragment.addTree(previous.tree), [
          changedRange(previous.text, text)
        ])
      : [];
  const tree = parser.parse(text, fragments);
  return { text, parser, tree, fragments: TreeFragment.addTree(tree, fragments) };
}
