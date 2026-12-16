// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import htmlParser from '@html-eslint/parser';
import { RuleTester } from 'eslint';
import type { JSRuleDefinition } from 'eslint';
import { describe, it, expect, beforeEach } from 'vitest';

import noUnexpectedAttributeValue from './no-unexpected-attribute-value.js';

const rule = noUnexpectedAttributeValue as unknown as JSRuleDefinition;

describe('noUnexpectedAttributeValue', () => {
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
    expect(noUnexpectedAttributeValue.meta).toBeDefined();
    expect(noUnexpectedAttributeValue.meta.type).toBe('problem');
    expect(noUnexpectedAttributeValue.meta.hasSuggestions).toBe(true);
    expect(noUnexpectedAttributeValue.meta.docs).toBeDefined();
    expect(noUnexpectedAttributeValue.meta.docs.description).toBe(
      'Disallow use of invalid attribute values for nve-* elements.'
    );
    expect(noUnexpectedAttributeValue.meta.docs.category).toBe('Best Practice');
    expect(noUnexpectedAttributeValue.meta.docs.recommended).toBe(true);
    expect(noUnexpectedAttributeValue.meta.docs.url).toContain('/docs/lint/');
    expect(noUnexpectedAttributeValue.meta.schema).toBeDefined();
    expect(noUnexpectedAttributeValue.meta.messages).toBeDefined();
    expect(noUnexpectedAttributeValue.meta.messages['no-unexpected-attribute-value']).toBe(
      'Unexpected value "{{value}}" for attribute "{{attribute}}" on <{{tagName}}>. Available values: {{validValues}}'
    );
    expect(noUnexpectedAttributeValue.meta.messages['unexpected-attribute-value-alternative']).toBe(
      'Unexpected value "{{value}}" for attribute "{{attribute}}" on <{{tagName}}>. Did you mean "{{alternative}}"?'
    );
    expect(noUnexpectedAttributeValue.meta.messages['suggest-replace-attribute-value']).toBe(
      'Replace "{{value}}" with "{{alternative}}"'
    );
  });

  it('should allow valid enum attribute values', () => {
    tester.run('should allow valid enum attribute values', rule, {
      valid: [
        `<nve-badge status="accent">Badge</nve-badge>`,
        `<nve-badge status="warning">Badge</nve-badge>`,
        `<nve-badge status="success">Badge</nve-badge>`,
        `<nve-badge status="danger">Badge</nve-badge>`
      ],
      invalid: []
    });
  });

  it('should allow an empty enum value only when the attribute declares it', () => {
    tester.run('empty enum values', rule, {
      valid: ['<nve-grid-column position></nve-grid-column>', '<nve-grid-column position=""></nve-grid-column>'],
      invalid: [
        {
          code: '<nve-grid-column position="invalid"></nve-grid-column>',
          errors: [{ messageId: 'no-unexpected-attribute-value' }]
        },
        {
          code: '<nve-badge status>Badge</nve-badge>',
          errors: [{ messageId: 'unexpected-attribute-value-alternative', suggestions: 1 }]
        }
      ]
    });
  });

  it('should defer deprecated enum values to the deprecation rule', () => {
    tester.run('should defer deprecated enum values to the deprecation rule', rule, {
      valid: [
        `<nve-badge status="trend-up">Badge</nve-badge>`,
        `<nve-button interaction="flat">Button</nve-button>`,
        `<nve-button interaction="inverse">Button</nve-button>`,
        `<nve-icon-button interaction="flat-emphasize" icon-name="menu"></nve-icon-button>`,
        `<nve-toast status="muted">Toast</nve-toast>`
      ],
      invalid: []
    });
  });

  it.each([
    { attribute: 'display', values: ['decimal', 'binary'] },
    { attribute: 'unit', values: ['b', 'kb', 'mb', 'gb', 'tb', 'pb'] },
    { attribute: 'unit-display', values: ['short', 'long'] }
  ])('should validate byte formatting $attribute values', ({ attribute, values }) => {
    tester.run(`byte formatting ${attribute}`, rule, {
      valid: values.map(value => `<nve-format-bytes ${attribute}="${value}">1024</nve-format-bytes>`),
      invalid: [
        {
          code: `<nve-format-bytes ${attribute}="invalid">1024</nve-format-bytes>`,
          errors: [
            {
              messageId: 'no-unexpected-attribute-value',
              data: {
                tagName: 'nve-format-bytes',
                attribute,
                value: 'invalid',
                validValues: [...values]
                  .sort((a, b) => a.localeCompare(b))
                  .map(value => `"${value}"`)
                  .join(', ')
              }
            }
          ]
        }
      ]
    });
  });

  it('should allow non-enum attribute values', () => {
    tester.run('should allow non-enum attribute values', rule, {
      valid: [
        `<nve-button>Button</nve-button>`,
        `<nve-icon name="check"></nve-icon>`,
        `<nve-badge>Badge</nve-badge>`,
        `<nve-sparkline data="[14, 18, 17, 20, 19, 24, 21]"></nve-sparkline>`
      ],
      invalid: []
    });
  });

  it('should allow valid attribute values', () => {
    tester.run('should allow valid attribute values', rule, {
      valid: [
        `<nve-button status="success">button</nve-button>`,
        `<nve-icon name="check"></nve-icon>`,
        `<nve-tooltip anchor="top" trigger="btn">tooltip</nve-tooltip>`,
        `<nve-toggletip anchor="top" trigger="btn">toggletip</nve-toggletip>`
      ],
      invalid: []
    });
  });

  it('should allow registered icon names', () => {
    tester.run('should allow registered icon names', rule, {
      valid: [
        '<nve-icon name="/icons/gpu.svg"></nve-icon>',
        '<nve-icon name="https://example.com/gpu.svg"></nve-icon>',
        '<nve-icon-button icon-name="/icons/gpu.svg" aria-label="GPU settings"></nve-icon-button>',
        '<nve-icon name="nvidia-gui:gpu" appearance="solid"></nve-icon>',
        '<nve-icon-button icon-name="nvidia-gui:gpu" aria-label="GPU settings"></nve-icon-button>'
      ],
      invalid: []
    });
  });

  it.each([
    { tag: 'nve-icon', attribute: 'name' },
    { tag: 'nve-icon-button', attribute: 'icon-name' }
  ])('should reject unnamespaced icon typos on $tag', ({ tag, attribute }) => {
    tester.run(`invalid ${tag} icon name`, rule, {
      valid: [`<${tag} ${attribute}="person"></${tag}>`],
      invalid: [
        {
          code: `<${tag} ${attribute}="perso"></${tag}>`,
          errors: [
            {
              messageId: 'unexpected-attribute-value-alternative',
              data: { tagName: tag, attribute, value: 'perso', alternative: 'person' },
              suggestions: [
                {
                  messageId: 'suggest-replace-attribute-value',
                  data: { value: 'perso', alternative: 'person' },
                  output: `<${tag} ${attribute}="person"></${tag}>`
                }
              ]
            }
          ]
        }
      ]
    });
  });

  it('should allow template bindings in attribute values', () => {
    tester.run('should allow template bindings', rule, {
      valid: [
        `<nve-badge status="\${status}">Badge</nve-badge>`,
        `<nve-badge status="{{status}}">Badge</nve-badge>`,
        `<nve-badge status="{status}">Badge</nve-badge>`,
        `<nve-badge status="{% status %}">Badge</nve-badge>`
      ],
      invalid: []
    });
  });

  it('should ignore non-nve elements', () => {
    tester.run('should ignore non-nve elements', rule, {
      valid: [
        `<div status="invalid">content</div>`,
        `<custom-element status="anything">content</custom-element>`,
        `<span data-status="value">text</span>`
      ],
      invalid: []
    });
  });

  it('should report invalid enum attribute values', () => {
    tester.run('should report invalid enum attribute values', rule, {
      valid: [],
      invalid: [
        {
          code: `<nve-badge status="invalid">Badge</nve-badge>`,
          errors: [
            {
              messageId: 'no-unexpected-attribute-value',
              data: {
                tagName: 'nve-badge',
                attribute: 'status',
                value: 'invalid',
                validValues:
                  '"accent", "danger", "failed", "finished", "ignored", "pending", "queued", "restarting", "running", "scheduled", "starting", "stopping", "success", "unknown", "warning"'
              }
            }
          ]
        }
      ]
    });
  });

  it('should suggest alternatives for similar values', () => {
    tester.run('should suggest alternatives for similar values', rule, {
      valid: [],
      invalid: [
        {
          code: `<nve-badge status="Accent">Badge</nve-badge>`,
          errors: [
            {
              messageId: 'unexpected-attribute-value-alternative',
              data: { tagName: 'nve-badge', attribute: 'status', value: 'Accent', alternative: 'accent' },
              suggestions: [
                {
                  messageId: 'suggest-replace-attribute-value',
                  data: { value: 'Accent', alternative: 'accent' },
                  output: `<nve-badge status="accent">Badge</nve-badge>`
                }
              ]
            }
          ]
        }
      ]
    });
  });
});
