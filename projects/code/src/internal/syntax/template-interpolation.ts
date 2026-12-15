// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Parser, type Input, type TreeFragment } from '@lezer/common';

type Range = { from: number; to: number };

function interpolationInput(input: Input, holes: readonly Range[]): Input {
  // Opaque identifiers preserve nested grammar structure; the mount overlay leaves expressions to the host parser.
  const read = (from: number, to: number) => {
    let text = '';
    let cursor = from;
    let first = 0;
    let upper = holes.length;
    while (first < upper) {
      const middle = (first + upper) >>> 1;
      if (holes[middle]!.to <= from) first = middle + 1;
      else upper = middle;
    }
    for (let index = first; index < holes.length; index++) {
      const hole = holes[index]!;
      if (hole.from >= to) break;
      const start = Math.max(from, hole.from);
      const end = Math.min(to, hole.to);
      text += input.read(cursor, start) + 'x'.repeat(end - start);
      cursor = end;
    }
    return text + input.read(cursor, to);
  };
  return {
    length: input.length,
    lineChunks: false,
    read,
    chunk: from => read(from, Math.min(input.length, from + 1024))
  };
}

class TemplateParser extends Parser {
  constructor(private readonly parser: Parser) {
    super();
  }

  createParse(input: Input, fragments: readonly TreeFragment[], ranges: readonly Range[]) {
    const holes: Range[] = [];
    const expanded: Range[] = [];
    for (const range of ranges) {
      const previous = expanded.at(-1);
      if (
        previous &&
        range.from - previous.to >= 3 &&
        input.read(previous.to, previous.to + 2) === '${' &&
        input.read(range.from - 1, range.from) === '}'
      ) {
        holes.push({ from: previous.to, to: range.from });
        previous.to = range.to;
      } else {
        expanded.push({ ...range });
      }
    }
    if (!holes.length) return this.parser.createParse(input, fragments, ranges);

    return this.parser.createParse(interpolationInput(input, holes), fragments, expanded);
  }
}

const parsers = new WeakMap<Parser, Parser>();

export function withTemplateInterpolations(parser: Parser): Parser {
  let nested = parsers.get(parser);
  if (!nested) {
    nested = new TemplateParser(parser);
    parsers.set(parser, nested);
  }
  return nested;
}
