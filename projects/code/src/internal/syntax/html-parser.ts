// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser as css } from '@lezer/css';
import { configureNesting, parser as source } from '@lezer/html';
import { parser as json } from '@lezer/json';

import { parser as javascript } from './javascript-parser.js';

const javascriptTypes = new Set([
  '',
  'module',
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript'
]);

function scriptType(attributes: Record<string, string>): string {
  const value = Object.entries(attributes).find(([name]) => name.toLowerCase() === 'type')?.[1] ?? '';
  const [essence = ''] = value.split(';', 1);
  return (essence.includes('/') ? essence : value).replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '').toLowerCase();
}

let typescript: typeof javascript | undefined;
let jsx: typeof javascript | undefined;
let tsx: typeof javascript | undefined;

export const parser: typeof source = source.configure({
  wrap: configureNesting([
    {
      tag: 'script',
      attrs: attributes => javascriptTypes.has(scriptType(attributes)),
      // Read the live binding during parsing because HTML and JavaScript import each other.
      get parser() {
        return javascript;
      }
    },
    {
      tag: 'script',
      attrs: attributes => scriptType(attributes) === 'text/typescript',
      get parser() {
        return (typescript ??= javascript.configure({ dialect: 'ts' }));
      }
    },
    {
      tag: 'script',
      attrs: attributes => scriptType(attributes) === 'text/jsx',
      get parser() {
        return (jsx ??= javascript.configure({ dialect: 'jsx' }));
      }
    },
    {
      tag: 'script',
      attrs: attributes => scriptType(attributes) === 'text/tsx',
      get parser() {
        return (tsx ??= javascript.configure({ dialect: 'ts jsx' }));
      }
    },
    {
      tag: 'script',
      attrs: attributes =>
        ['application/json', 'application/ld+json', 'importmap', 'speculationrules'].includes(scriptType(attributes)),
      parser: json
    },
    { tag: 'style', parser: css }
  ])
});
