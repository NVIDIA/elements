// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Input, SyntaxNodeRef, TreeCursor } from '@lezer/common';

function getLiteralRanges(template: { from: number; to: number; cursor(): TreeCursor }, input: Pick<Input, 'read'>) {
  const overlay: { from: number; to: number }[] = [];
  let from = template.from + 1;
  const cursor = template.cursor();
  if (cursor.firstChild()) {
    do {
      if (cursor.from > from) overlay.push({ from, to: cursor.from });
      from = cursor.to;
      if (cursor.name === 'Escape' && /^\\[`\\$]$/.test(input.read(cursor.from, cursor.to))) from--;
    } while (cursor.nextSibling());
  }
  if (from < template.to - 1) overlay.push({ from, to: template.to - 1 });
  return overlay;
}

export function readTaggedTemplate(
  node: SyntaxNodeRef,
  input: Pick<Input, 'read'>
):
  | {
      language: 'html' | 'css';
      ranges: { from: number; to: number }[];
    }
  | undefined {
  if (node.name !== 'TaggedTemplateExpression') return undefined;
  const tag = node.node.getChild('Expression');
  const template = tag?.nextSibling;
  if (tag?.name !== 'VariableName' || template?.name !== 'TemplateString') return undefined;
  const language = input.read(tag.from, tag.to);
  if (language !== 'html' && language !== 'css') return undefined;
  return { language, ranges: getLiteralRanges(template, input) };
}
