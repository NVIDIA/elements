import assert from 'node:assert/strict';
import { test } from 'node:test';
import parser from '@typescript-eslint/parser';
import { ESLint, RuleTester } from 'eslint';

import { browserTypescriptConfig, nodeTypescriptConfig } from '../configs/typescript.js';
import rule from './no-jsdoc-implementation-values.js';

const tester = new RuleTester({ languageOptions: { parser } });

function diagnostic(value, line = 1) {
  return { messageId: 'implementation-value', data: { value }, line };
}

test('flags implementation values in JSDoc prose', () => {
  tester.run('no-jsdoc-implementation-values', rule, {
    valid: [
      '/** Use `sm` for a compact button. */\nconst size = "sm";',
      '/** Distance in CSS pixels. A negative value moves toward the start. */\nconst offset = 0;',
      '/** Use 1 in ascending order. */\nconst direction = 1;',
      '/** The command restores 100% scale. */\nconst reset = () => {};',
      '/** When `false`, the control stays closed. */\nconst open = false;',
      '/** Falls back to the document language. */\nconst locale = "";',
      '/** @param [offset] - A distance in CSS pixels. */\nfunction move(offset = 24) {}',
      '/** @default */\nconst count = 3;',
      '/** @since 1.2.3 */\nconst component = {};',
      '/** See [the example](https://example.com/24px#abc) and {@link https://example.com/500ms}. */\nconst button = {};',
      '/**\n * Adjusts spacing.\n * @example setGap("24px");\n * setGap("48px");\n */\nfunction setGap(gap) {}',
      '/**\n * Adjusts spacing.\n * ```css\n * div { gap: 24px; }\n * ```\n */\nconst control = {};',
      '/* A 24px height. */\n/*** 24px */\n// Defaults to true.\nconst width = "24px";'
    ],
    invalid: [
      {
        code: 'class Button {\n  /**\n   * - `xs` - Extra small size with a 24px height.\n   */\n  @property() size?: Size;\n}',
        errors: [diagnostic('24px', 3)]
      },
      {
        code: '/** @cssprop --height - Defaults to `1.25em`. */\nclass Component {}',
        errors: [diagnostic('`1.25em`')]
      },
      {
        code: '/** Height: 20dvh. Radius: .5rem. Duration: 150ms. */\nconst options = {};',
        errors: [diagnostic('20dvh'), diagnostic('.5rem'), diagnostic('150ms')]
      },
      {
        code: '/** Fills with #aabbcc or rgb(0 0 0). */\nconst color = "";',
        errors: [diagnostic('#aabbcc'), diagnostic('rgb(0 0 0)')]
      },
      {
        code: '/** The width defaults to 100%. */\nconst width = "";',
        errors: [diagnostic('100%')]
      },
      {
        code: '/**\n * Defaults to\n * false.\n */\nconst selected = false;',
        errors: [diagnostic('false', 3)]
      },
      {
        code: "/** Defaults to 'compact'. */\nconst mode = 'compact';",
        errors: [diagnostic("'compact'")]
      },
      {
        code: '/** Defaults to -2.5. */\nconst limit = -2.5;',
        errors: [diagnostic('-2.5')]
      },
      {
        code: '/** @defaultValue [1, 2] */\nconst stops = [1, 2];',
        errors: [diagnostic('[1, 2]')]
      },
      {
        code: '/** @param {number} [offset=24] - A distance in CSS pixels. */\nfunction move(offset = 24) {}',
        errors: [diagnostic('24')]
      },
      {
        code: '/**\r\n * @example setGap("32px");\r\n * @returns A fixed 24px gap.\r\n */\r\nfunction setGap(gap) {}',
        errors: [diagnostic('24px', 3)]
      }
    ]
  });
});

test('enables the rule for TypeScript implementation files', async () => {
  const ruleId = 'local-typescript/no-jsdoc-implementation-values';
  for (const overrideConfig of [browserTypescriptConfig, nodeTypescriptConfig]) {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig });
    const config = await eslint.calculateConfigForFile('src/component.ts');
    const testConfig = await eslint.calculateConfigForFile('src/component.test.ts');
    const exampleConfig = await eslint.calculateConfigForFile('src/component.examples.ts');
    assert.equal(config.rules[ruleId][0], 2);
    assert.equal(testConfig.rules[ruleId], undefined);
    assert.equal(exampleConfig.rules[ruleId], undefined);
  }
});
