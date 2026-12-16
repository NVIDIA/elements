// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import css from '@eslint/css';
import { RuleTester } from 'eslint';
import type { JSRuleDefinition } from 'eslint';
import { describe, it, expect, beforeEach } from 'vitest';

import noDeprecatedCssImports, { deprecatedImports } from './no-deprecated-css-imports.js';

const rule = noDeprecatedCssImports as unknown as JSRuleDefinition;

describe('noDeprecatedCssImports', () => {
  let tester: RuleTester;

  beforeEach(() => {
    tester = new RuleTester({
      language: 'css/css',
      languageOptions: {
        tolerant: true
      },
      plugins: {
        css
      }
    });
  });

  it('should define rule metadata', () => {
    expect(noDeprecatedCssImports.meta).toBeDefined();
    expect(noDeprecatedCssImports.meta.type).toBe('problem');
    expect(noDeprecatedCssImports.meta.docs).toBeDefined();
    expect(noDeprecatedCssImports.meta.docs.description).toBe('Disallow use of deprecated CSS import paths.');
    expect(noDeprecatedCssImports.meta.docs.category).toBe('Best Practice');
    expect(noDeprecatedCssImports.meta.docs.recommended).toBe(true);
    expect(noDeprecatedCssImports.meta.docs.url).toContain('/docs/lint/');
    expect(noDeprecatedCssImports.meta.schema).toBeDefined();
    expect(noDeprecatedCssImports.meta.messages).toBeDefined();
  });

  it('should allow valid use of CSS import paths', () => {
    tester.run('should allow valid use of CSS import paths', rule, {
      valid: [
        `@import '@nvidia-elements/themes/fonts/inter.css';`,
        `@import '@nvidia-elements/themes/index.css';`,
        `@import '@nvidia-elements/themes/high-contrast.css';`,
        `@import '@nvidia-elements/themes/reduced-motion.css';`,
        `@import '@nvidia-elements/themes/compact.css';`,
        `@import '@nvidia-elements/themes/dark.css';`,
        `@import '@nvidia-elements/themes/debug.css';`,
        `@import '@nvidia-elements/styles/typography.css';`,
        `@import '@nvidia-elements/styles/layout.css';`,
        `@import '@nvidia-elements/styles/view-transitions.css';`
      ],
      invalid: []
    });
  });

  it('should ignore non-import at-rules', () => {
    tester.run('should ignore non-import at-rules', rule, {
      valid: [
        '@media screen { body { color: red; } }',
        '@charset "utf-8";',
        '@layer theme;',
        '@keyframes fade { from { opacity: 0; } to { opacity: 1; } }'
      ],
      invalid: []
    });
  });

  it('should ignore import at-rules that have no prelude', () => {
    tester.run('should ignore import at-rules that have no prelude', rule, {
      valid: ['@import;', '@import ;'],
      invalid: []
    });
  });

  it('should cover CSS entrypoints documented in the migration guide', () => {
    expect(deprecatedImports['@maglev/elements/index.css']).toContain(
      `@import '@nvidia-elements/styles/view-transitions.css';`
    );
    expect(deprecatedImports['@maglev/elements/inter.css']).toBe(`@import '@nvidia-elements/themes/fonts/inter.css';`);
  });

  it('should not allow use of deprecated CSS import paths', () => {
    tester.run('should not allow use of deprecated CSS import paths', rule, {
      valid: [],
      invalid: [
        {
          code: `@import '@maglev/elements/index.css';`,
          output: `@import '@nvidia-elements/themes/fonts/inter.css';
@import '@nvidia-elements/themes/index.css';
@import '@nvidia-elements/themes/high-contrast.css';
@import '@nvidia-elements/themes/reduced-motion.css';
@import '@nvidia-elements/themes/compact.css';
@import '@nvidia-elements/themes/dark.css';
@import '@nvidia-elements/themes/debug.css';
@import '@nvidia-elements/styles/typography.css';
@import '@nvidia-elements/styles/layout.css';
@import '@nvidia-elements/styles/view-transitions.css';`,
          errors: [
            {
              messageId: 'deprecated-css-import',
              data: {
                value: '@maglev/elements/index.css',
                alternative: `
@import '@nvidia-elements/themes/fonts/inter.css';
@import '@nvidia-elements/themes/index.css';
@import '@nvidia-elements/themes/high-contrast.css';
@import '@nvidia-elements/themes/reduced-motion.css';
@import '@nvidia-elements/themes/compact.css';
@import '@nvidia-elements/themes/dark.css';
@import '@nvidia-elements/themes/debug.css';
@import '@nvidia-elements/styles/typography.css';
@import '@nvidia-elements/styles/layout.css';
@import '@nvidia-elements/styles/view-transitions.css';`.trim()
              }
            }
          ]
        },
        {
          code: `@import '@maglev/elements/inter.css';`,
          output: `@import '@nvidia-elements/themes/fonts/inter.css';`,
          errors: [
            {
              messageId: 'deprecated-css-import',
              data: {
                value: '@maglev/elements/inter.css',
                alternative: `@import '@nvidia-elements/themes/fonts/inter.css';`
              }
            }
          ]
        },
        {
          code: `@import '@maglev/elements/css/module.layout.css';`,
          output: `@import '@nvidia-elements/styles/layout.css';`,
          errors: [
            {
              messageId: 'deprecated-css-import',
              data: {
                value: '@maglev/elements/css/module.layout.css',
                alternative: `@import '@nvidia-elements/styles/layout.css';`.trim()
              }
            }
          ]
        },
        {
          code: `@import '@maglev/elements/css/module.typography.css';`,
          output: `@import '@nvidia-elements/styles/typography.css';`,
          errors: [
            {
              messageId: 'deprecated-css-import',
              data: {
                value: '@maglev/elements/css/module.typography.css',
                alternative: `@import '@nvidia-elements/styles/typography.css';`.trim()
              }
            }
          ]
        }
      ]
    });
  });

  it('should fix deprecated imports while preserving valid imports', () => {
    tester.run('should fix deprecated imports while preserving valid imports', rule, {
      valid: [],
      invalid: [
        {
          code: `@import '@nvidia-elements/themes/fonts/inter.css';
@import '@maglev/elements/css/module.layout.css';
@import '@nvidia-elements/themes/dark.css';`,
          output: `@import '@nvidia-elements/themes/fonts/inter.css';
@import '@nvidia-elements/styles/layout.css';
@import '@nvidia-elements/themes/dark.css';`,
          errors: [
            {
              messageId: 'deprecated-css-import',
              data: {
                value: '@maglev/elements/css/module.layout.css',
                alternative: `@import '@nvidia-elements/styles/layout.css';`.trim()
              }
            }
          ]
        }
      ]
    });
  });
});
