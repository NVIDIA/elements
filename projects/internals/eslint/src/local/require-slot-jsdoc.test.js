import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, test } from 'node:test';
import { ESLint, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import { litConfig } from '../configs/lit.js';
import rule from './require-slot-jsdoc.js';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });
const missingDefault = { messageId: 'missing-default-slot' };
const missingNamed = name => ({ messageId: 'missing-named-slot', data: { name } });

tester.run('require-slot-jsdoc', rule, {
  valid: [
    {
      name: 'should accept documented default and named slots on a decorated component',
      code: `/**
         * @element nve-component
         * @slot - Main content.
         * @slot prefix - Content before the label.
         * @slot default - Content explicitly assigned to the name default.
         */
        @scopedRegistry()
        export class Component {
          render() {
            return html\`<slot></slot><slot name></slot><slot name=""></slot>
              <SLOT NAME="prefix"></SLOT><slot name=default></slot>\`;
          }
        }`
    },
    {
      name: 'should ignore dynamic slot names, inert template content, and slot assignments',
      code: `/** @element nve-component */
        class Component {
          render() {
            return html\`
              <slot name=\${name}></slot>
              <slot name="prefix-\${name}"></slot>
              <slot .name=\${name}></slot>
              <slot ?name=\${hasName}></slot>
              <template><div><slot name="inert"></slot></div></template>
              <div slot="prefix"></div>
              <!-- <slot></slot> -->
            \`;
          }
        }`
    },
    {
      name: 'should ignore templates outside a component and in nested non-component classes',
      code: `const template = html\`<slot></slot>\`;
        /** @element nve-component */
        class Component {
          createRenderer() {
            return class Renderer {
              render() { return html\`<slot></slot>\`; }
            };
          }
        }`
    }
  ],
  invalid: [
    {
      name: 'should exclude the exact anchor slot name',
      code: `/** @element nve-component */
        class Component {
          render() { return html\`<slot name="anchor"></slot><slot name="anchor-end"></slot>\`; }
        }`,
      errors: [missingNamed('anchor-end')]
    },
    {
      name: 'should report an undocumented slot on a component identified by static metadata',
      code: `export class Component {
          static readonly metadata = { tag: 'nve-component' };
          render() { return html\`<slot></slot>\`; }
        }`,
      filename: 'component.ts',
      errors: [{ ...missingDefault, line: 3, column: 34 }]
    },
    {
      name: 'should report each missing slot only once across templates in the same class',
      code: `/** @element nve-component */
        class Component {
          render() {
            return html\`<slot></slot><slot name=""></slot><slot name="prefix"></slot>
              \${showFallback ? html\`<slot name="prefix"></slot><slot name="suffix"></slot>\` : nothing}\`;
          }
          renderFallback() { return html\`<slot name="suffix"></slot>\`; }
        }`,
      errors: [missingDefault, missingNamed('prefix'), missingNamed('suffix')]
    },
    {
      name: 'should match each component’s own documentation and use exact slot names',
      code: `/**
         * @element nve-first
         * @slot prefix
         * @slot Prefix-end
         */
        export class First {
          render() { return html\`<slot name="prefix"></slot><slot name="prefix-end"></slot>\`; }
        }
        /** @element nve-second */
        export class Second {
          render() { return html\`<slot name="prefix"></slot>\`; }
        }`,
      errors: [missingNamed('prefix-end'), missingNamed('prefix')]
    },
    {
      name: 'should distinguish a literal default name from the unnamed slot',
      code: `/**
         * @element nve-component
         * @slot default - A named slot.
         * @slot {value} - A runtime slot.
         */
        class Component {
          render() { return html\`<slot name="default"></slot><slot></slot>\`; }
        }`,
      errors: [missingDefault]
    }
  ]
});

test('should exempt slots assigned by children of the matching parent across TypeScript project files', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'elements-slot-jsdoc-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const src = join(cwd, 'src');
  await mkdir(src);
  await writeFile(join(cwd, 'tsconfig.json'), JSON.stringify({ include: ['src/**/*.ts'] }));

  await writeFile(
    join(src, 'component.ts'),
    `
    import { hostAttr as assignHostAttr } from '@nvidia-elements/core/internal';
    export class Component {
      static metadata = { tag: 'nve-component' };
      render() { return html\`<slot name="header"></slot><slot name="footer"></slot>
        <slot name="actions"></slot><slot></slot>\`; }
    }
    export class ComponentHeading {
      static metadata = { tag: 'nve-component-heading', parents: ['nve-component', 'nve-other'] };
      @assignHostAttr() slot = 'header';
    }
    export class UnrelatedActions {
      static metadata = { tag: 'nve-component-actions', parents: ['nve-other'] };
      @assignHostAttr() slot = 'actions';
    }
    export class UndecoratedActions {
      static metadata = { tag: 'nve-undecorated-actions', parents: ['nve-component'] };
      slot = 'actions';
    }
  `
  );

  const footer = slot => `export class Footer {
    static metadata = { tag: 'nve-component-footer', parents: ['nve-component'] };
    connectedCallback() { this.slot = '${slot}'; }
  }`;
  await writeFile(join(src, 'footer.ts'), footer('footer'));
  await writeFile(join(src, 'unused.examples.ts'), footer('actions'));

  const ruleId = 'local/require-slot-jsdoc';
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [...litConfig, { languageOptions: { parserOptions: { tsconfigRootDir: cwd } } }],
    ruleFilter: rule => rule.ruleId === ruleId
  });
  const [result] = await eslint.lintFiles('src/component.ts');
  assert.ok(result.messages.every(message => message.ruleId === ruleId && message.severity === 2));
  assert.deepEqual(
    result.messages.map(({ message }) => message),
    [
      'Add an `@slot actions` tag to the component JSDoc for this named slot.',
      'Add an `@slot - …` tag to the component JSDoc for the default slot.'
    ]
  );
});
