// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createVisitors } from '@html-eslint/eslint-plugin/lib/rules/utils/visitors.js';
import type { Rule } from 'eslint';

import { elements } from '../internals/metadata.js';
import { defineRuleDocumentation } from '../rule-documentation.js';
import type { HtmlTagNode } from '../rule-types.js';

const COMPACT_CONTAINERS: ReadonlySet<string> = new Set(['nve-page-header', 'nve-toolbar']);
const FORM_CONTROLS: ReadonlySet<string> = new Set(
  elements.filter(element => element.manifest?.metadata?.behavior === 'form').map(element => element.name.toLowerCase())
);

function findAncestor(node: HtmlTagNode | undefined, tags: ReadonlySet<string>): HtmlTagNode | undefined {
  let current = node;
  while (current) {
    if (current.type === 'Tag' && tags.has(current.name.toLowerCase())) {
      return current;
    }
    current = current.parent;
  }
  return undefined;
}

const rule: Rule.RuleModule & { meta: { docs: { category: string } } } = {
  meta: {
    type: 'problem' as const,
    docs: defineRuleDocumentation({
      name: 'prefer-aria-label-in-compact-containers',
      description: 'Prefer aria-label on form controls inside toolbars and page headers.',
      category: 'Best Practice',
      recommended: true,
      examples: {
        language: 'html',
        valid: '<nve-input><label>Name</label><input /></nve-input>',
        invalid: '<nve-toolbar><nve-input><label>Search</label><input /></nve-input></nve-toolbar>'
      }
    }),
    schema: [],
    messages: {
      ['prefer-aria-label']:
        'Remove <label> from <{{control}}> inside <{{container}}> and use aria-label instead to preserve the compact layout.'
    }
  },
  create(context: Rule.RuleContext) {
    return createVisitors(context, {
      Tag(node: HtmlTagNode) {
        if (node.name.toLowerCase() !== 'label') {
          return;
        }

        const control = findAncestor(node.parent, FORM_CONTROLS);
        if (!control) {
          return;
        }

        const container = findAncestor(control.parent, COMPACT_CONTAINERS);
        if (!container) {
          return;
        }

        context.report({
          node,
          messageId: 'prefer-aria-label',
          data: {
            control: control.name.toLowerCase(),
            container: container.name.toLowerCase()
          }
        });
      }
    });
  }
};

export default rule;
