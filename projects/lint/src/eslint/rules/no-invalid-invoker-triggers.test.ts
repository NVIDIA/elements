// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, beforeEach } from 'vitest';
import { RuleTester } from 'eslint';
import type { JSRuleDefinition } from 'eslint';
import htmlParser from '@html-eslint/parser';
import noInvalidInvokerTriggers from './no-invalid-invoker-triggers.js';

const rule = noInvalidInvokerTriggers as unknown as JSRuleDefinition;

const validElements =
  'nve-button, nve-icon-button, nve-menu-item, nve-sort-button, nve-tabs-item, nve-tag, nve-steps-item, nve-copy-button, nve-media-fullscreen-button, nve-media-loop-button, nve-media-mute-button, nve-media-pause-button, nve-media-pip-button, nve-media-seek-button';

const commandElements = `${validElements}, nve-code-editor, nve-media-playback-rate-select, nve-media-time-range, nve-media-volume-range, nve-tree-node, nve-viewport-minimap, nve-viewport-zoom-range`;

describe('noInvalidInvokerTriggers', () => {
  let tester: RuleTester;

  beforeEach(() => {
    tester = new RuleTester({
      languageOptions: {
        parser: htmlParser
      }
    });
  });

  it('allows Editor association while rejecting unrelated invoker attributes', () => {
    tester.run('no-invalid-invoker-triggers', rule, {
      valid: ['<nve-code-editor commandfor="project"></nve-code-editor>'],
      invalid: [
        {
          code: '<nve-code-editor popovertarget="project"></nve-code-editor>',
          errors: [{ messageId: 'no-invalid-invoker-triggers' }]
        }
      ]
    });
  });

  it('should define rule metadata', () => {
    expect(noInvalidInvokerTriggers.meta).toBeDefined();
    expect(noInvalidInvokerTriggers.meta.type).toBe('problem');
    expect(noInvalidInvokerTriggers.meta.docs).toBeDefined();
    expect(noInvalidInvokerTriggers.meta.docs.description).toBe(
      'Disallow unsupported invoker trigger attributes on nve-* elements.'
    );
    expect(noInvalidInvokerTriggers.meta.docs.category).toBe('Best Practice');
    expect(noInvalidInvokerTriggers.meta.docs.recommended).toBe(true);
    expect(noInvalidInvokerTriggers.meta.docs.url).toContain('/docs/lint/');
    expect(noInvalidInvokerTriggers.meta.schema).toEqual([]);
    expect(noInvalidInvokerTriggers.meta.messages).toBeDefined();
    expect(noInvalidInvokerTriggers.meta.messages['no-invalid-invoker-triggers']).toBe(
      'Unexpected use of "{{attribute}}" on <{{element}}>. Invoker attributes are only valid on supported controls: {{validElements}}.'
    );
  });

  it('should allow popovertarget on valid button-type elements', () => {
    tester.run('popovertarget on button-type elements', rule, {
      valid: [
        '<nve-button popovertarget="my-popover">Open</nve-button>',
        '<nve-icon-button popovertarget="my-popover"></nve-icon-button>',
        '<nve-menu-item popovertarget="my-popover">Item</nve-menu-item>',
        '<nve-sort-button popovertarget="my-popover">Sort</nve-sort-button>',
        '<nve-tabs-item popovertarget="my-popover">Tab</nve-tabs-item>',
        '<nve-tag popovertarget="my-popover">Tag</nve-tag>',
        '<nve-steps-item popovertarget="my-popover">Step</nve-steps-item>',
        '<nve-copy-button popovertarget="my-popover"></nve-copy-button>',
        '<nve-media-fullscreen-button popovertarget="my-popover"></nve-media-fullscreen-button>',
        '<nve-media-pip-button popovertarget="my-popover"></nve-media-pip-button>'
      ],
      invalid: []
    });
  });

  it('should allow commandfor on supported controls', () => {
    tester.run('commandfor on supported controls', rule, {
      valid: [
        '<nve-button commandfor="my-panel">Toggle</nve-button>',
        '<nve-icon-button commandfor="my-panel"></nve-icon-button>',
        '<nve-tag commandfor="my-panel">Tag</nve-tag>',
        '<nve-tree-node command="--open" commandfor="my-panel">Open</nve-tree-node>',
        '<nve-media-pause-button commandfor="my-player"></nve-media-pause-button>',
        '<nve-media-pip-button commandfor="my-player"></nve-media-pip-button>',
        '<nve-media-playback-rate-select commandfor="my-player"></nve-media-playback-rate-select>',
        '<nve-media-mute-button commandfor="my-player"></nve-media-mute-button>',
        '<nve-media-seek-button commandfor="my-player"></nve-media-seek-button>',
        '<nve-viewport-minimap commandfor="viewport"></nve-viewport-minimap>',
        '<nve-viewport-zoom-range commandfor="viewport"></nve-viewport-zoom-range>',
        '<nve-media-time-range commandfor="my-player"></nve-media-time-range>',
        '<nve-media-volume-range commandfor="my-player"></nve-media-volume-range>',
        '<nve-media-loop-button commandfor="my-player"></nve-media-loop-button>',
        '<nve-media-fullscreen-button commandfor="my-player"></nve-media-fullscreen-button>'
      ],
      invalid: []
    });
  });

  it('should allow interestfor on valid button-type elements', () => {
    tester.run('interestfor on button-type elements', rule, {
      valid: [
        '<nve-button interestfor="my-tooltip">Hover</nve-button>',
        '<nve-icon-button interestfor="my-tooltip"></nve-icon-button>',
        '<nve-media-pip-button interestfor="my-tooltip"></nve-media-pip-button>'
      ],
      invalid: []
    });
  });

  it.each([
    'nve-media-playback-rate-select',
    'nve-media-time-range',
    'nve-media-volume-range',
    'nve-tree-node',
    'nve-viewport-minimap',
    'nve-viewport-zoom-range'
  ])('should only allow command targeting on %s', element => {
    tester.run(`unsupported invoker attributes on ${element}`, rule, {
      valid: [`<${element} commandfor="target"></${element}>`],
      invalid: ['popovertarget', 'interestfor'].map(attribute => ({
        code: `<${element} commandfor="target" ${attribute}="panel"></${element}>`,
        errors: [
          {
            messageId: 'no-invalid-invoker-triggers',
            data: { attribute, element, validElements }
          }
        ]
      }))
    });
  });

  it('should ignore non-nve elements', () => {
    tester.run('ignore non-nve elements', rule, {
      valid: [
        '<button popovertarget="my-popover">Open</button>',
        '<div popovertarget="my-popover">Div</div>',
        '<custom-element commandfor="my-panel">Custom</custom-element>',
        '<my-button interestfor="my-tooltip">Button</my-button>'
      ],
      invalid: []
    });
  });

  it('should ignore nve elements without invoker attributes', () => {
    tester.run('ignore elements without invoker attributes', rule, {
      valid: [
        '<nve-badge status="success">Badge</nve-badge>',
        '<nve-card>Content</nve-card>',
        '<nve-input value="text"></nve-input>'
      ],
      invalid: []
    });
  });

  it('should report popovertarget on non-button nve elements', () => {
    tester.run('popovertarget on non-button elements', rule, {
      valid: [],
      invalid: [
        {
          code: '<nve-badge popovertarget="my-popover">Badge</nve-badge>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'popovertarget', element: 'nve-badge', validElements }
            }
          ]
        },
        {
          code: '<nve-card popovertarget="my-popover">Card</nve-card>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'popovertarget', element: 'nve-card', validElements }
            }
          ]
        },
        {
          code: '<nve-input popovertarget="my-popover"></nve-input>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'popovertarget', element: 'nve-input', validElements }
            }
          ]
        }
      ]
    });
  });

  it('should report commandfor on non-button nve elements', () => {
    tester.run('commandfor on non-button elements', rule, {
      valid: [],
      invalid: [
        {
          code: '<nve-badge commandfor="my-panel">Badge</nve-badge>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'commandfor', element: 'nve-badge', validElements: commandElements }
            }
          ]
        },
        {
          code: '<nve-tooltip commandfor="my-panel">Tooltip</nve-tooltip>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'commandfor', element: 'nve-tooltip', validElements: commandElements }
            }
          ]
        }
      ]
    });
  });

  it('should report interestfor on non-button nve elements', () => {
    tester.run('interestfor on non-button elements', rule, {
      valid: [],
      invalid: [
        {
          code: '<nve-card interestfor="my-tooltip">Card</nve-card>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'interestfor', element: 'nve-card', validElements }
            }
          ]
        }
      ]
    });
  });

  it('should report multiple invoker attributes on the same non-button element', () => {
    tester.run('multiple invoker attributes on same element', rule, {
      valid: [],
      invalid: [
        {
          code: '<nve-badge popovertarget="my-popover" commandfor="my-panel">Badge</nve-badge>',
          errors: [
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'popovertarget', element: 'nve-badge', validElements }
            },
            {
              messageId: 'no-invalid-invoker-triggers',
              data: { attribute: 'commandfor', element: 'nve-badge', validElements: commandElements }
            }
          ]
        }
      ]
    });
  });

  it('should allow multiple invoker attributes on valid button-type elements', () => {
    tester.run('multiple invoker attributes on button-type elements', rule, {
      valid: ['<nve-button popovertarget="my-popover" commandfor="my-panel">Button</nve-button>'],
      invalid: []
    });
  });
});
