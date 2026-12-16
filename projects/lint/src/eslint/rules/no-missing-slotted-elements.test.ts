// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import htmlParser from '@html-eslint/parser';
import { RuleTester } from 'eslint';
import type { JSRuleDefinition } from 'eslint';
import { describe, it, expect, beforeEach } from 'vitest';

import noMissingSlottedElements from './no-missing-slotted-elements.js';

const rule = noMissingSlottedElements as unknown as JSRuleDefinition;

describe('noMissingSlottedElements', () => {
  let tester: RuleTester;

  beforeEach(() => {
    tester = new RuleTester({
      languageOptions: {
        parser: htmlParser,
        parserOptions: {
          frontmatter: true
        }
      }
    });
  });

  it('should define rule metadata', () => {
    expect(noMissingSlottedElements.meta).toBeDefined();
    expect(noMissingSlottedElements.meta.type).toBe('problem');
    expect(noMissingSlottedElements.meta.docs).toBeDefined();
    expect(noMissingSlottedElements.meta.docs.description).toBe('Disallow use of missing slotted elements.');
    expect(noMissingSlottedElements.meta.docs.category).toBe('Best Practice');
    expect(noMissingSlottedElements.meta.docs.recommended).toBe(true);
    expect(noMissingSlottedElements.meta.docs.url).toContain('/docs/lint/');
    expect(noMissingSlottedElements.meta.schema).toBeDefined();
    expect(noMissingSlottedElements.meta.messages).toBeDefined();
    expect(noMissingSlottedElements.meta.messages['unexpected-missing-slotted-element']).toBe(
      'Unexpected use of missing slotted element {{selector}}'
    );
    expect(noMissingSlottedElements.meta.messages['missing-default-slot-content']).toBe(
      'Element <{{tagName}}> requires default slot content.'
    );
  });

  it('should allow valid use slotted elements', () => {
    tester.run('should allow valid use slotted elements', rule, {
      valid: [
        `<nve-input>
          <label>label</label>
          <input type="text" />
          <nve-control-message>message</nve-control-message>
        </nve-input>`,
        `<nve-input>
          <input type="text" />
        </nve-input>`,
        '<nve-input><label>Name<input type="text" /></label></nve-input>',
        '<nve-listbox><label>Run mode</label><select size="2"><option>Standard</option></select></nve-listbox>',
        `<nve-button>
          button
        </nve-button>`,
        `<nve-logo>
          <img src="./logo.svg" alt="NVIDIA" />
        </nve-logo>`,
        `<nve-logo>NV</nve-logo>`,
        `<nve-input>\${}</nve-input>`,
        `<nve-input>{{ }}</nve-input>`,
        `<nve-input>{% %}</nve-input>`,
        `<nve-combobox>
          <input type="search" />
          <datalist></datalist>
        </nve-combobox>`,
        `<nve-combobox>
          <input type="search" />
          <select><option value="a"></option></select>
        </nve-combobox>`
      ],
      invalid: []
    });
  });

  it('should report unexpected use of missing slotted elements', () => {
    tester.run('unexpected use of missing slotted elements', rule, {
      valid: [],
      invalid: [
        {
          code: `<nve-input></nve-input>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'input' } }]
        },
        {
          code: '<nve-listbox><label>Run mode</label></nve-listbox>',
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'select' } }]
        },
        {
          code: `<nve-textarea></nve-textarea>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'textarea' } }]
        },
        {
          code: `<nve-checkbox></nve-checkbox>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'input[type="checkbox"]' } }]
        },
        {
          code: `<nve-radio></nve-radio>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'input[type="radio"]' } }]
        },
        {
          code: `<nve-range></nve-range>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'input[type="range"]' } }]
        },
        {
          code: `<nve-combobox><input type="search" /></nve-combobox>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'datalist, select' } }]
        },
        {
          code: `<nve-combobox><datalist></datalist></nve-combobox>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'input[type="search"]' } }]
        }
      ]
    });
  });

  it('should allow one direct default-slotted tab item', () => {
    tester.run('tab item groups', rule, {
      valid: [
        '<nve-tabs-item-group><nve-tabs-item>Tab</nve-tabs-item><button slot="suffix">Close</button></nve-tabs-item-group>',
        '<nve-tabs-item-group><button slot="prefix">Pin</button><nve-tabs-item slot="">Tab</nve-tabs-item></nve-tabs-item-group>',
        '<nve-tabs-item-group> \n <nve-tabs-item>Tab</nve-tabs-item> <!-- comment --> </nve-tabs-item-group>'
      ],
      invalid: []
    });
  });

  it('should report groups without exactly one direct default-slotted tab item', () => {
    tester.run('invalid tab item groups', rule, {
      valid: [],
      invalid: [
        {
          code: '<nve-tabs-item-group></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group><button slot="suffix">Close</button></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group><nve-tabs-item slot="suffix">Tab</nve-tabs-item></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group><div><nve-tabs-item>Tab</nve-tabs-item></div></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group><nve-tabs-item>One</nve-tabs-item><nve-tabs-item slot="">Two</nve-tabs-item></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group>Label<nve-tabs-item>Tab</nve-tabs-item></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        },
        {
          code: '<nve-tabs-item-group><span>Label</span><nve-tabs-item>Tab</nve-tabs-item></nve-tabs-item-group>',
          errors: [{ messageId: 'unexpected-slot-content' }]
        }
      ]
    });
  });

  it('should not guess templated tab items or dynamic slot assignments', () => {
    tester.run('dynamic tab item groups', rule, {
      valid: [
        '<nve-tabs-item-group>${items}</nve-tabs-item-group>',
        '<nve-tabs-item-group><nve-tabs-item slot=${slotName}>Tab</nve-tabs-item></nve-tabs-item-group>',
        '<nve-tabs-item-group><nve-tabs-item .slot=${slotName}>Tab</nve-tabs-item></nve-tabs-item-group>',
        '<nve-tabs-item-group><nve-tabs-item :slot="slotName">Tab</nve-tabs-item></nve-tabs-item-group>'
      ],
      invalid: []
    });
  });

  it('should allow tree nodes with default slot content', () => {
    tester.run('tree nodes with default slot content', rule, {
      valid: [
        `<nve-tree-node>node text</nve-tree-node>`,
        `<nve-tree-node><nve-tree-node>child</nve-tree-node></nve-tree-node>`,
        `<nve-tree-node>label<div slot="content">details</div></nve-tree-node>`,
        `<nve-tree-node>\${label}</nve-tree-node>`
      ],
      invalid: []
    });
  });

  it('should report tree nodes missing default slot content', () => {
    tester.run('tree nodes missing default slot content', rule, {
      valid: [],
      invalid: [
        {
          code: `<nve-tree-node></nve-tree-node>`,
          errors: [{ messageId: 'missing-default-slot-content', data: { tagName: 'nve-tree-node' } }]
        },
        {
          code: `<nve-tree-node><div slot="content">x</div></nve-tree-node>`,
          errors: [{ messageId: 'missing-default-slot-content', data: { tagName: 'nve-tree-node' } }]
        },
        {
          code: `<nve-tree-node>   </nve-tree-node>`,
          errors: [{ messageId: 'missing-default-slot-content', data: { tagName: 'nve-tree-node' } }]
        }
      ]
    });
  });

  it('should report logos missing default slot content', () => {
    tester.run('logos missing default slot content', rule, {
      valid: [],
      invalid: [
        {
          code: `<nve-logo></nve-logo>`,
          errors: [{ messageId: 'missing-default-slot-content', data: { tagName: 'nve-logo' } }]
        },
        {
          code: `<nve-logo><span slot="prefix">NV</span></nve-logo>`,
          errors: [{ messageId: 'missing-default-slot-content', data: { tagName: 'nve-logo' } }]
        }
      ]
    });
  });

  it('should report custom required elements', () => {
    tester.run('unexpected use of missing slotted elements', rule, {
      valid: [],
      invalid: [
        {
          options: [{ 'nve-card': { required: ['nve-card-content'] } }],
          code: `<nve-card></nve-card>`,
          errors: [{ messageId: 'unexpected-missing-slotted-element', data: { selector: 'nve-card-content' } }]
        }
      ]
    });
  });
});
