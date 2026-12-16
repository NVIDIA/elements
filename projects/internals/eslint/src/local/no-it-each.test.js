import { test } from 'node:test';
import { RuleTester } from 'eslint';

import rule from './no-it-each.js';

test('requires individual it() cases', () => {
  const tester = new RuleTester();
  tester.run('no-it-each', rule, {
    valid: [
      "it('should render', () => {});",
      "it.skip('should render', () => {});",
      'items.each(item => item.render());',
      'items.skip.each(item => item.render());',
      "it[method]('should render', () => {});",
      'class Runner { #each() {} run(it) { it.#each(); } }',
      "const example = 'it.each(cases)';"
    ],
    invalid: [
      {
        code: "it.each(cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: "it['each'](cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: "it.skip.each(cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: "it.only.each(cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: "it.concurrent.each(cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: "it.concurrent.skip['each'](cases)('should render %s', () => {});",
        errors: [{ messageId: 'no-it-each' }]
      },
      {
        code: 'const runCases = it.each;',
        errors: [{ messageId: 'no-it-each' }]
      }
    ]
  });
});
