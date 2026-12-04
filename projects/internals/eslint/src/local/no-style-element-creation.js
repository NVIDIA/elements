// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

const BROWSER_GLOBALS = new Set(['globalThis', 'window', 'self']);

function getStaticString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
}

function getMemberName(node) {
  if (node.computed) return getStaticString(node.property);
  return node.property.name;
}

function isBrowserDocument(node, sourceCode) {
  if (node.type === 'Identifier') {
    return node.name === 'document' && sourceCode.isGlobalReference(node);
  }
  return (
    node.type === 'MemberExpression' &&
    getMemberName(node) === 'document' &&
    node.object.type === 'Identifier' &&
    BROWSER_GLOBALS.has(node.object.name) &&
    sourceCode.isGlobalReference(node.object)
  );
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    name: 'no-style-element-creation',
    docs: { description: 'Require constructable stylesheets for programmatic styling.' },
    schema: [],
    messages: {
      'use-constructable-stylesheet':
        'Use new CSSStyleSheet() and adopt it with adoptedStyleSheets on the target document or shadow root.'
    }
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || getMemberName(callee) !== 'createElement') return;
        if (getStaticString(node.arguments[0])?.toLowerCase() !== 'style') return;
        if (!isBrowserDocument(callee.object, context.sourceCode)) return;
        context.report({ node, messageId: 'use-constructable-stylesheet' });
      }
    };
  }
};
