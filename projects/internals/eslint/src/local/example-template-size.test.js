import { RuleTester } from 'eslint';

import rule from './example-template-size.js';

const tester = new RuleTester();

function example(content) {
  return 'export const Demo = { render: () => html`' + content + '` };';
}

tester.run('example-template-size', rule, {
  valid: [
    { name: 'ignores leading spaces', code: example(`\n    ${'a'.repeat(3998)}\n`) },
    {
      name: 'ignores leading tabs and spaces in patterns',
      filename: '/patterns/demo.examples.ts',
      code: example(`\n\t \t${'a'.repeat(9998)}\n`)
    }
  ],
  invalid: [
    {
      name: 'counts content, line breaks, and inline spacing',
      code: example(`\n \t${'a'.repeat(3997)} b\n`),
      errors: [{ messageId: 'template-too-large', data: { name: 'Demo', length: '4001', max: '4000' } }]
    },
    {
      name: 'counts interpolation source',
      code: example(`\n\t${'a'.repeat(3993)}` + '${value}\n'),
      errors: [{ messageId: 'template-too-large', data: { name: 'Demo', length: '4003', max: '4000' } }]
    }
  ]
});
