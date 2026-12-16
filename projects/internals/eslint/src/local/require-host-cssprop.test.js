import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it, test } from 'node:test';
import { ESLint, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import { litConfig } from '../configs/lit.js';
import rule from './require-host-cssprop.js';

RuleTester.describe = describe;
RuleTester.it = it;

const fixture = mkdtempSync(join(tmpdir(), 'elements-host-cssprop-'));
after(() => rmSync(fixture, { recursive: true, force: true }));

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

function withStyles(name, files, code) {
  const directory = mkdtempSync(join(fixture, 'component-'));
  for (const [file, css] of Object.entries(files)) writeFileSync(join(directory, file), css);
  return { name, code, filename: join(directory, 'component.ts') };
}

function missing(name, source = './component.css') {
  return { messageId: 'missing-cssprop', data: { name, source } };
}

tester.run('require-host-cssprop', rule, {
  valid: [
    withStyles(
      'should accept a documented public property and ignore private properties and theme tokens',
      { 'component.css': ':host { --color: red; --_private: red; --nve-sys-color: red; --nve-ref-space: 0; }' },
      `import styles from './component.css?inline';
        /** @cssprop --color - Text color. */
        @scopedRegistry()
        export class Component {
          static metadata = { tag: 'nve-component' };
          static styles = useStyles([styles]);
        }`
    ),
    withStyles(
      'should ignore properties applied to descendants, slotted elements, and pseudo-elements',
      {
        'component.css': `
        :host .child { --descendant: 0 }
        :host > .child, :host ::slotted(*) { --slotted: 0 }
        :host::before { --pseudo: 0 }
        [data-host=":host"] { --attribute: 0 }
        :host { & > a { --nested-descendant: 0 } .child { --implicit-descendant: 0 } }
        :host { color: var(--reference-only) }
      `
      },
      `import styles from './component.css?inline';
        /** @element nve-component */
        export class Component { static styles = useStyles([styles]); }`
    ),
    withStyles(
      'should ignore stylesheets and classes outside the component styles',
      { 'component.css': ':host { --size: 1em }', 'global.css': ':host { --global-only: 1em }' },
      `import styles from './component.css';
        import globalStyles from './global.css?inline';
        class Service { static styles = useStyles([styles]); }
        /** @element nve-component */
        export class Component { static styles = useStyles([...Base.styles]); }`
    ),
    withStyles(
      'should leave missing or malformed stylesheets to their own diagnostics',
      { 'invalid.css': ':host { --size: var(' },
      `import styles from './component.css?inline';
        import invalid from './invalid.css?inline';
        /** @element nve-component */
        export class Component { static styles = useStyles([styles, invalid]); }`
    )
  ],
  invalid: [
    {
      ...withStyles(
        'should exclude only the exact custom property name',
        { 'component.css': ':host { --state-color-base: red; --state-color-base-hover: blue; }' },
        `import styles from './component.css?inline';
          /** @element nve-component */
          export class Component { static styles = useStyles([styles]); }`
      ),
      errors: [missing('--state-color-base-hover')]
    },
    {
      ...withStyles(
        'should report each undocumented property once across host states and conditional rules',
        {
          'component.css': `
            :host { --gap: 0; --gap: 1em; }
            :host([selected]), .fallback { --gap: 2em; --selected-color: red; }
            @media (width < 500px) {
              :host {
                @supports (display: grid) { --columns: 1; }
                &:hover { --hover-color: red; }
              }
            }
          `
        },
        `import styles from './component.css?inline';
          /** @element nve-component */
          export class Component { static styles = useStyles([styles]); }`
      ),
      errors: [missing('--gap'), missing('--selected-color'), missing('--columns'), missing('--hover-color')]
    },
    {
      ...withStyles(
        'should use each class stylesheet when a file declares multiple components',
        { 'component.css': ':host { --size: 1em; }', 'second.css': ':host { --border: 0; }' },
        `import first from './component.css?inline';
          import second from './second.css?inline';
          /**
           * @element nve-first
           * @cssprop --size
           */
          export class First { static styles = useStyles([first]); }
          export class Second {
            static metadata = { tag: 'nve-second' };
            static styles = useStyles([second]);
          }`
      ),
      errors: [missing('--border', './second.css')]
    },
    {
      name: 'should report undocumented declarations in static Lit CSS templates',
      filename: 'component.ts',
      code: `import { css as styles } from 'lit';
        /** @element nve-component */
        export class Component {
          static styles = [styles\`:host { --gap: 1em; }\`];
        }`,
      errors: [missing('--gap', 'inline CSS')],
      output: null
    }
  ]
});

test('should report CSS-only changes through the shared Lit config', async () => {
  const cwd = mkdtempSync(join(fixture, 'lit-config-'));
  const src = join(cwd, 'src');
  const style = join(src, 'component.css');
  mkdirSync(src);
  writeFileSync(
    join(src, 'component.ts'),
    `import styles from './component.css?inline';
     /**
      * @element nve-component
      * @cssprop --size
      */
     export class Component { static styles = useStyles([styles]); }`
  );
  writeFileSync(style, ':host { --size: 1em; }');

  const ruleId = 'local/require-host-cssprop';
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [...litConfig, { languageOptions: { parserOptions: { project: false } } }],
    ruleFilter: rule => rule.ruleId === ruleId
  });
  const [before] = await eslint.lintFiles('src/component.ts');
  assert.deepEqual(before.messages, []);

  writeFileSync(style, ':host { --size: 1em; --gap: 0; }');
  const [after] = await eslint.lintFiles('src/component.ts');
  assert.deepEqual(
    after.messages.map(({ ruleId, severity, messageId }) => ({ ruleId, severity, messageId })),
    [{ ruleId, severity: 2, messageId: 'missing-cssprop' }]
  );
  assert.match(after.messages[0].message, /--gap/u);
});
