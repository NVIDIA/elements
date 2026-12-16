// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { findAttr } from '@html-eslint/eslint-plugin/lib/rules/utils/node.js';
import { createVisitors } from '@html-eslint/eslint-plugin/lib/rules/utils/visitors.js';
import type { Rule } from 'eslint';

import { defineRuleDocumentation } from '../rule-documentation.js';
import type { HtmlTagNode } from '../rule-types.js';

const DEPRECATED_ICONS = {
  'chevron-right': 'chevron',
  'chevron-down': 'chevron',
  'chevron-left': 'chevron',
  'additional-actions': 'more-actions',
  analytics: 'pie-chart',
  annotation: 'transparent-box',
  'app-switcher': 'switch-apps',
  assist: 'chat-bubble',
  checkmark: 'check',
  date: 'calendar',
  docs: 'book',
  'expand-full-screen': 'maximize',
  'expand-panel': 'arrow-stop',
  'collapse-panel': 'arrow-stop',
  failed: 'x-circle',
  'favorite-filled': 'star',
  'favorite-outline': 'star-stroke',
  information: 'information-circle',
  maintenance: 'wrench',
  'navigate-to': 'arrow',
  'open-external-link': 'arrow-angle',
  location: 'map-pin',
  'pinned-1': 'pin',
  project: 'folder',
  settings: 'gear',
  'thumb-up-stroke': 'thumb',
  user: 'person',
  'video-pause': 'pause',
  'video-play': 'play',
  'video-stop': 'stop',
  visible: 'eye',
  warning: 'exclamation-triangle',
  'thumb-stroke': 'thumb',
  'bell-stroke': 'bell',
  'bookmark-stroke': 'bookmark',
  'dot-stroke': 'dot',
  'filter-stroke': 'filter',
  'flag-stroke': 'flag',
  'globe-alt-stroke': 'globe-alt',
  'information-circle-stroke': 'information-circle',
  'pointer-stroke': 'pointer',
  'question-mark-circle-stroke': 'question-mark-circle'
};

const rule = {
  meta: {
    type: 'problem' as const,
    docs: defineRuleDocumentation({
      name: 'no-deprecated-icon-names',
      description: 'Disallow use of deprecated icon names.',
      category: 'Best Practice',
      recommended: true,
      examples: {
        language: 'html',
        valid: '<nve-icon name="warning-fill"></nve-icon>',
        invalid: '<nve-icon name="warning"></nve-icon>'
      }
    }),
    schema: [],
    messages: {
      ['unexpected-deprecated-icon-attribute']:
        'Unexpected use of deprecated icon name of {{deprecated}}. Use {{alternative}} instead.'
    }
  },
  create(context: Rule.RuleContext) {
    return createVisitors(context, {
      Tag(node: HtmlTagNode) {
        if (node.name === 'nve-icon') {
          const attr = findAttr(node, 'name');
          if (attr) {
            const deprecated = ((attr.value && attr.value.value) || '').toLowerCase();
            const alternative = DEPRECATED_ICONS[deprecated as keyof typeof DEPRECATED_ICONS];

            if (alternative) {
              context.report({
                node: attr,
                data: {
                  alternative,
                  deprecated
                },
                messageId: 'unexpected-deprecated-icon-attribute'
              });
            }
          }
        }
      }
    });
  }
} as const;

export default rule;
