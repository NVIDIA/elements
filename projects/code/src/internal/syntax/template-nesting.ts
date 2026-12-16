// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parseMixed, type Parser, type ParseWrapper } from '@lezer/common';

import { withTemplateInterpolations } from './template-interpolation.js';
import { readTaggedTemplate } from './template-source.js';

export function createTemplateNesting(resolve: (language: 'html' | 'css') => Parser): ParseWrapper {
  return (...args) => {
    const [inner, input, fragments, ranges] = args;
    const read = (from: number, to: number) => {
      let text = '';
      for (const range of ranges) {
        const start = Math.max(from, range.from);
        const end = Math.min(to, range.to);
        if (start < end) text += input.read(start, end);
      }
      return text;
    };
    return parseMixed(node => {
      const template = readTaggedTemplate(node, { read });
      if (!template) return null;
      return { parser: withTemplateInterpolations(resolve(template.language)), overlay: template.ranges };
    })(inner, input, fragments, ranges);
  };
}
