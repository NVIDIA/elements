import { findAttr } from '@html-eslint/eslint-plugin/lib/rules/utils/node.js';
import { createVisitors } from '@html-eslint/eslint-plugin/lib/rules/utils/visitors.js';

import { hasAutoAssignedSlot } from './auto-assigned-slots.js';
import { getClassJSDocTags, getComponentTag } from './component-jsdoc.js';
import { findEnclosingClass } from './utils.js';

const excludedSlots = ['anchor'];

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Requires component @slot tags for projection slots with statically known names.' },
    schema: [],
    messages: {
      'missing-default-slot': 'Add an `@slot - …` tag to the component JSDoc for the default slot.',
      'missing-named-slot': 'Add an `@slot {{name}}` tag to the component JSDoc for this named slot.'
    }
  },
  create(context) {
    const { sourceCode } = context;
    const knownSlots = new WeakMap();

    return createVisitors(context, {
      Tag(node) {
        if (node.name.toLowerCase() !== 'slot' || isInsideTemplate(node)) return;
        const name = getSlotName(node);
        if (name === undefined || excludedSlots.includes(name)) return;
        const templateNode = sourceCode.getNodeByRangeIndex(node.range[0]);
        const component = templateNode && findEnclosingClass(templateNode);
        if (component?.type !== 'ClassDeclaration') return;

        if (!knownSlots.has(component)) knownSlots.set(component, getComponentSlots(sourceCode, component));
        const slots = knownSlots.get(component);
        if (!slots || slots.names.has(name)) return;
        slots.names.add(name);
        if (name && hasAutoAssignedSlot(sourceCode, slots.tagName, name)) return;
        context.report({ node, messageId: name ? 'missing-named-slot' : 'missing-default-slot', data: { name } });
      }
    });
  }
};

function getComponentSlots(sourceCode, component) {
  const tags = getClassJSDocTags(sourceCode, component);
  const tagName = getComponentTag(component) ?? tags.find(tag => tag.tag === 'element')?.name;
  if (tagName === undefined) return null;
  const documented = tags.filter(tag => tag.tag === 'slot' && !tag.type).map(tag => (tag.name === '-' ? '' : tag.name));
  return { tagName, names: new Set(documented) };
}

function getSlotName(node) {
  if (findAttr(node, '.name') || findAttr(node, '?name')) return;
  const value = findAttr(node, 'name')?.value;
  if (value?.parts?.some(part => part.type === 'Template')) return;
  return value?.value ?? '';
}

function isInsideTemplate(node) {
  for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.type === 'Tag' && ancestor.name.toLowerCase() === 'template') return true;
  }
  return false;
}
