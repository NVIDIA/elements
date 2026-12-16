// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Parser } from '@lezer/common';
import { parser as css } from '@lezer/css';
import { parser as go } from '@lezer/go';
import { parser as json } from '@lezer/json';
import { parser as source, GFM, parseCode } from '@lezer/markdown';
import { parser as python } from '@lezer/python';
import { parser as xml } from '@lezer/xml';
import { parser as yaml } from '@lezer/yaml';

import { parser as html } from './html-parser.js';
import { parser as javascript } from './javascript-parser.js';
import { parser as tsx } from './tsx-parser.js';
import { parser as typescript } from './typescript-parser.js';

const fences = new Map<string, Parser>([
  ['css', css],
  ['go', go],
  ['html', html],
  ['javascript', javascript],
  ['js', javascript],
  ['json', json],
  ['python', python],
  ['py', python],
  ['typescript', typescript],
  ['ts', typescript],
  ['tsx', tsx],
  ['xml', xml],
  ['yaml', yaml],
  ['yml', yaml]
]);

export const parser = source.configure([
  GFM,
  parseCode({
    codeParser: info => {
      const [language = ''] = info.trimStart().split(/\s+/, 1);
      return fences.get(language.toLowerCase()) ?? null;
    },
    htmlParser: html
  })
]);
