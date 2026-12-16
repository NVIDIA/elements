// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import { ESLint, RuleTester } from 'eslint';
import browserGlobals from 'globals';
import tseslint from 'typescript-eslint';

import { browserJavaScriptConfig, browserTypescriptConfig } from '../index.js';
import noStyleElementCreation from './no-style-element-creation.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { globals: browserGlobals.browser }
});

tester.run('no-style-element-creation', noStyleElementCreation, {
  valid: [
    'const sheet = new CSSStyleSheet(); document.adoptedStyleSheets.push(sheet);',
    'document.createElement("div");',
    'document.createElement(tagName);',
    'document[method]("style");',
    'document.createElement();',
    'document.createElement("style ");',
    'renderer.createElement("style");',
    'renderer.document.createElement("style");',
    'function render(document) { return document.createElement("style"); }',
    'function render(window) { return window.document.createElement("style"); }',
    'const markup = "<style>p { color: red; }</style>";'
  ],
  invalid: [
    'document.createElement("style");',
    "document.createElement('STYLE');",
    'document.createElement(`style`);',
    'globalThis.document.createElement("style");',
    'window["document"]["createElement"]("style");',
    'self.document.createElement("style");',
    'globalThis?.document?.createElement?.("style");',
    {
      code: 'const style: HTMLStyleElement = globalThis.document.createElement("style");',
      languageOptions: { parser: tseslint.parser }
    }
  ].map(entry => ({
    ...(typeof entry === 'string' ? { code: entry } : entry),
    errors: [{ messageId: 'use-constructable-stylesheet' }],
    output: null
  }))
});

const presets = [
  { config: browserJavaScriptConfig, plugin: 'local-javascript', extensions: ['js'] },
  { config: browserTypescriptConfig, plugin: 'local-typescript', extensions: ['ts', 'tsx'] }
];

test('enables the rule for browser source and test files', async () => {
  for (const { config, plugin, extensions } of presets) {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: config });
    const rule = `${plugin}/no-style-element-creation`;
    for (const extension of extensions) {
      for (const filename of [
        `src/button/button.${extension}`,
        `src/button/button.test.${extension}`,
        `src/button/button.browser.test.${extension}`,
        `src/button/button.test.axe.${extension}`,
        `src/test/helpers/dom.${extension}`
      ]) {
        const fileConfig = await eslint.calculateConfigForFile(filename);
        assert.deepEqual(fileConfig.rules[rule], [2], filename);
      }
    }
  }
});
