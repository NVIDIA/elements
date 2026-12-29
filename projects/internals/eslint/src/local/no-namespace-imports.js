/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow runtime namespace imports.' },
    schema: [],
    messages: {
      useNamedImports: 'Use named imports instead of a namespace import to help bundlers remove unused exports.'
    }
  },
  create(context) {
    return {
      ImportNamespaceSpecifier(node) {
        if (node.parent.importKind !== 'type') context.report({ node, messageId: 'useNamedImports' });
      }
    };
  }
};
