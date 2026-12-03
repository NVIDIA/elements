/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    name: 'no-it-each',
    docs: {
      description: 'Require separate it() calls for test cases.',
      recommended: true
    },
    schema: [],
    messages: {
      'no-it-each': 'Write a separate it() for each case.'
    }
  },
  create(context) {
    return {
      MemberExpression(node) {
        const { computed, property } = node;
        const isEach = computed
          ? property.value === 'each'
          : property.type === 'Identifier' && property.name === 'each';
        if (!isEach) return;

        let root = node.object;
        while (root.type === 'MemberExpression') {
          root = root.object;
        }

        if (root.type === 'Identifier' && root.name === 'it') {
          context.report({ node, messageId: 'no-it-each' });
        }
      }
    };
  }
};
