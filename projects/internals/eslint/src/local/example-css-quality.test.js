import { RuleTester } from 'eslint';

import rule from './example-css-quality.js';

const tester = new RuleTester();

function example(textLength, indentation = '') {
  return (
    'export const Demo = { render: () => html`\n' +
    indentation +
    '<p style="color:red">' +
    'a'.repeat(textLength) +
    '</p>\n` };'
  );
}

const excessCss = {
  messageId: 'excessive-custom-styles',
  data: { name: 'Demo', percent: '10.1' }
};

tester.run('example-css-quality', rule, {
  valid: [
    { name: 'accepts CSS at the limit', code: example(63) },
    { name: 'accepts the same CSS with indentation', code: example(63, '\t    ') }
  ],
  invalid: [
    { name: 'reports CSS exceeding the limit', code: example(62), errors: [excessCss] },
    { name: 'indentation does not dilute the CSS ratio', code: example(62, '\t    '), errors: [excessCss] }
  ]
});
