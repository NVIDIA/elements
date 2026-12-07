import { getClassJSDocTags } from './component-jsdoc.js';

const elementTags = new Set(['element', 'customElement', 'customelement', 'tag', 'tagname']);
const min = 100;
const max = 250;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Require custom element JSDoc descriptions to contain 100 to 250 characters.'
    },
    schema: [],
    messages: {
      'missing-description': 'Add an @description with {{min}} to {{max}} characters.',
      'description-length': 'Element @description has {{length}} characters. Use {{min}} to {{max}} characters.'
    }
  },
  create(context) {
    const { sourceCode } = context;

    return {
      ClassDeclaration(node) {
        const tags = getClassJSDocTags(sourceCode, node);
        const element = tags.find(({ tag }) => elementTags.has(tag));
        if (!element) {
          return;
        }

        const description = tags.findLast(({ tag }) => tag === 'description');
        if (!description) {
          context.report({ loc: element.comment.loc, messageId: 'missing-description', data: { min, max } });
          return;
        }

        const length = [...description.description.replace(/\s+/gu, ' ').trim()].length;
        if (length < min || length > max) {
          context.report({
            loc: description.comment.loc,
            messageId: 'description-length',
            data: { min, max, length }
          });
        }
      }
    };
  }
};
