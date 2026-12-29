import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Linter } from 'eslint';

import { browserJavaScriptConfig, nodeJavaScriptConfig } from './javascript.js';
import { browserTypescriptConfig, nodeTypescriptConfig } from './typescript.js';

for (const [name, preset, extension] of [
  ['browser JavaScript', browserJavaScriptConfig, 'js'],
  ['Node JavaScript', nodeJavaScriptConfig, 'js'],
  ['browser TypeScript', browserTypescriptConfig, 'ts'],
  ['Node TypeScript', nodeTypescriptConfig, 'ts']
]) {
  const namespaceRule =
    extension === 'ts' ? 'local-typescript/no-namespace-imports' : 'local-javascript/no-namespace-imports';
  test(`${name} rejects runtime namespace imports`, () => {
    const linter = new Linter();
    const config = [...preset, { languageOptions: { parserOptions: { project: false } } }];
    const lint = (code, overrides = {}) =>
      linter.verify(code, [...config, { rules: overrides }], {
        filename: `src/example.${extension}`,
        ruleFilter: ({ ruleId }) => ruleId === namespaceRule || ruleId === 'no-restricted-syntax'
      });

    for (const code of ["import * as lib from 'lib';", "import main,\n * as lib from './lib.js';"]) {
      const messages = lint(code);
      assert.equal(messages.length, 1);
      assert.equal(messages[0].ruleId, namespaceRule);
      assert.equal(messages[0].severity, 2);
      assert.match(messages[0].message, /named imports/);
    }

    assert.deepEqual(lint("import main, { value as alias } from 'lib'; import './define.js';"), []);
    assert.deepEqual(lint("export * from 'lib'; export * as api from 'lib'; import('lib');"), []);
    if (extension === 'ts') {
      assert.deepEqual(lint("import type * as types from 'lib';"), []);
      const messages = lint("import * as lib from 'lib'; class Example { private value = lib.value; }", {
        [namespaceRule]: 'off'
      });
      assert.deepEqual(
        messages.map(message => message.message),
        ['Use #private instead']
      );
    }
  });
}
