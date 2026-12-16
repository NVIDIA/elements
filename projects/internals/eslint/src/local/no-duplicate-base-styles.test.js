// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it, test } from 'node:test';
import parser from '@typescript-eslint/parser';
import { ESLint, RuleTester } from 'eslint';

import { litConfig } from '../configs/lit.js';
import rule from './no-duplicate-base-styles.js';

RuleTester.describe = describe;
RuleTester.it = it;

const root = mkdtempSync(join(tmpdir(), 'elements-base-styles-'));
after(() => rmSync(root, { recursive: true, force: true }));

const importBaseStyles = "import { useStyles } from '@nvidia-elements/foundations/internal/styles';";
const importStylesheet = "import styles from './component.css?inline';";
const component = 'class Component { static styles = useStyles([styles]); }';
const ruleId = 'local/no-duplicate-base-styles';

function createFixture(stylesheet, code) {
  const cwd = mkdtempSync(join(root, 'component-'));
  const directory = join(cwd, 'src');
  const filename = join(directory, 'component.ts');
  const cssFile = join(directory, 'component.css');
  mkdirSync(directory);
  writeFileSync(filename, code);
  writeFileSync(cssFile, stylesheet);
  return { cwd, filename, cssFile };
}

function fixture(name, stylesheet, code = `${importBaseStyles}\n${importStylesheet}\n${component}`) {
  const { filename } = createFixture(stylesheet, code);
  return { name, code, filename };
}

function duplicate(line) {
  return { messageId: 'duplicate-box-sizing', data: { file: './component.css', line } };
}

function duplicateDisplay(line) {
  return { messageId: 'duplicate-host-display', data: { file: './component.css', line } };
}

new RuleTester({ languageOptions: { parser } }).run('no-duplicate-base-styles', rule, {
  valid: [
    fixture(
      'allows border-box in stylesheets without the shared reset',
      ':host { box-sizing: border-box }',
      `${importStylesheet} class Component { static styles = styles; }`
    ),
    fixture(
      'ignores another helper with the same name',
      ':host { box-sizing: border-box }',
      `import { useStyles } from './another-module.js'; ${importStylesheet} ${component}`
    ),
    fixture(
      'ignores a stylesheet used outside the Foundations call',
      ':host { box-sizing: border-box }',
      `${importBaseStyles} ${importStylesheet} class Component { static styles = [...useStyles([]), styles]; }`
    ),
    fixture(
      'ignores shadowed stylesheet imports',
      ':host { box-sizing: border-box }',
      `${importBaseStyles} ${importStylesheet} function configure(styles) { return useStyles([styles]); }`
    ),
    fixture(
      'ignores shadowed Foundations imports',
      ':host { box-sizing: border-box }',
      `${importBaseStyles} ${importStylesheet} function configure(useStyles) { return useStyles([styles]); }`
    ),
    fixture(
      'allows other values, comments, and feature queries',
      `
      /* :host { box-sizing: border-box } */
      :host { box-sizing: content-box; --sizing: border-box; box-sizing: var(--sizing); }
      @supports (box-sizing: border-box) { :host { box-sizing: inherit; } }
    `
    ),
    fixture(
      'preserves box sizing on slotted content and exposed parts',
      `::slotted(.item) { box-sizing: border-box; width: 100px; padding: 10px; }
       :host { & ::slotted(*) { box-sizing: border-box; } }
       ::slotted(*) { & { box-sizing: border-box; } }
       .child, slot::slotted(.item) { box-sizing: border-box; }
       nve-child::part(panel) { box-sizing: border-box; }`
    ),
    fixture(
      'keeps explicit box sizing below a local content-box ancestor',
      `.parent { box-sizing: content-box; }
       .item { box-sizing: border-box; width: 100px; padding: 10px; }`
    ),
    fixture('keeps explicit box sizing after a host reset', ':host { all: initial; box-sizing: border-box; }'),
    fixture(
      'keeps inherited box sizing when another stylesheet may change it',
      '.item { box-sizing: border-box; }',
      `${importBaseStyles} ${importStylesheet}
       const override = '.parent { box-sizing: content-box; }';
       class Component { static styles = useStyles([styles, override]); }`
    ),
    fixture('keeps important border-box overrides', ':host { box-sizing: border-box !important; }'),
    fixture(
      'allows block display on inner elements, qualified hosts, mixed selectors, and conditional rules',
      `.child, :host(.visible), :host > .inner { display: block; }
       :host, .fallback { display: block; }
       :host { display: block !important; }
       @media (width > 600px) { :host { display: block; } }`
    ),
    fixture('keeps a host display restored after a local reset', ':host { all: initial; display: block; }'),
    fixture(
      'keeps a host display restored after a competing rule',
      '@media (width > 600px) { :host { display: grid; } } :host { display: block; }'
    ),
    fixture(
      'keeps a host display restored after a nested competing rule',
      ':host { @media (width > 600px) { display: grid; } display: block; }'
    ),
    fixture(
      'keeps block display restored after a nested host selector changes it',
      ':host { & { display: grid; } } :host { display: block; }'
    ),
    fixture(
      'keeps block display restored after a logical host selector changes it',
      ':is(:is(:host)) { display: grid; } :host { display: block; }'
    ),
    fixture(
      'keeps block display restored after a double-negated host selector changes it',
      ':not(:not(:host)) { display: grid; } :host { display: block; }'
    ),
    fixture(
      'skips stylesheet lists that are mutated before use',
      ':host { display: block; }',
      `${importBaseStyles} ${importStylesheet}
       const componentStyles = [styles];
       componentStyles.unshift(':host { display: grid; }');
       class Component { static styles = useStyles(componentStyles); }`
    ),
    fixture(
      'skips stylesheet lists that can escape through another alias',
      ':host { display: block; }',
      `${importBaseStyles} ${importStylesheet}
       const componentStyles = [styles];
       const sharedStyles = componentStyles;
       configure(sharedStyles);
       class Component { static styles = useStyles(componentStyles); }`
    ),
    fixture(
      'skips directly exported stylesheet lists',
      ':host { display: block; }',
      `${importBaseStyles} ${importStylesheet}
       export const componentStyles = [styles];
       export const configure = () => useStyles(componentStyles);`
    ),
    fixture(
      'keeps a host display that can override a preceding shared stylesheet',
      ':host { display: block; }',
      `${importBaseStyles} ${importStylesheet}
       const previous = ':host { display: grid; }';
       const componentStyles = [styles];
       ${component}
       class Other { static styles = useStyles([previous, ...componentStyles]); }`
    ),
    fixture(
      'keeps a host display that can override earlier styles through another import of the same stylesheet',
      ':host { display: block; }',
      `${importBaseStyles} ${importStylesheet}
       import alsoStyles from './component.css?inline';
       const previous = ':host { display: grid; }';
       ${component}
       class Other { static styles = useStyles([previous, alsoStyles]); }`
    )
  ],
  invalid: [
    {
      ...fixture(
        'reports each declaration once',
        `:host { box-sizing: border-box; }
        @media (width < 600px) { .child { BOX-SIZING: /* comment */ BORDER-BOX } }`,
        `${importBaseStyles} ${importStylesheet} ${component} class Other { static styles = useStyles([styles]); }`
      ),
      errors: [duplicate(1), duplicate(2)]
    },
    {
      ...fixture(
        'recognizes aliased Foundations imports and spread arrays',
        '.child { box-sizing: border-box }',
        `import { useStyles as applyStyles } from '@nvidia-elements/foundations/internal/styles';
        ${importStylesheet} class Component { static styles = [...applyStyles([...[[styles]]])]; }`
      ),
      errors: [duplicate(1)]
    },
    {
      ...fixture(
        'recognizes a namespace import',
        '.child { box-sizing: border-box }',
        `import * as foundations from '@nvidia-elements/foundations/internal/styles';
        ${importStylesheet} class Component { static styles = foundations.useStyles([styles]); }`
      ),
      errors: [duplicate(1)]
    },
    {
      ...fixture(
        'follows a stylesheet through a static list',
        '.child { box-sizing: border-box }\n:host { DISPLAY: /* default */ BLOCK; }',
        `${importBaseStyles} ${importStylesheet}
        const componentStyles = [styles];
        const sharedStyles = componentStyles;
        class Component { static styles = useStyles(sharedStyles); }`
      ),
      errors: [duplicate(1), duplicateDisplay(2)]
    },
    {
      ...fixture('reports the plain host default', ':host { display: block; }'),
      errors: [duplicateDisplay(1)]
    },
    {
      ...fixture(
        'distinguishes a wrapped host ancestor from a host target',
        ':is(:host) .child { display: grid; } :host { display: block; }'
      ),
      errors: [duplicateDisplay(1)]
    }
  ]
});

test('the Lit config detects a CSS-only edit with the local Foundations entry point', async () => {
  const { cwd, cssFile } = createFixture(
    ':host { box-sizing: inherit; }',
    `import { useStyles } from './internal/styles/index.js'; ${importStylesheet} ${component}`
  );
  writeFileSync(join(cwd, 'package.json'), '{"name":"@nvidia-elements/foundations"}');
  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [...litConfig, { languageOptions: { parserOptions: { project: false } } }],
    ruleFilter: ({ ruleId: id }) => id === ruleId
  });
  const [before] = await eslint.lintFiles('src/component.ts');
  assert.deepEqual(before.messages, []);

  writeFileSync(cssFile, ':host { box-sizing: border-box;\n  display: block; }');
  const [after] = await eslint.lintFiles('src/component.ts');
  assert.deepEqual(
    after.messages.map(({ ruleId, severity, messageId }) => ({ ruleId, severity, messageId })),
    [
      { ruleId, severity: 2, messageId: 'duplicate-box-sizing' },
      { ruleId, severity: 2, messageId: 'duplicate-host-display' }
    ]
  );
  assert.match(after.messages[0].message, /\.\/component\.css:1/u);
  assert.match(after.messages[1].message, /\.\/component\.css:2/u);
});
