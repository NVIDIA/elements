import {
  getInlineArrayCallbackMethod,
  getLayoutReadListeners,
  getMemberName,
  getTypeInformation
} from './dom-layout.js';

const litElementDeclaration = /[/\\]node_modules[/\\]lit-element[/\\](?:development[/\\])?lit-element\.d\.ts$/u;

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    name: 'no-layout-read-in-render',
    docs: {
      description: 'Keeps synchronous geometry reads out of Lit render methods.',
      category: 'Performance',
      recommended: false
    },
    schema: [],
    messages: {
      'read-in-render':
        '`{{name}}` reads geometry during Lit render(). Measure separately and render from component state.'
    }
  },
  create(context) {
    const types = getTypeInformation(context);
    if (!types) return {};

    const renderPaths = [];
    const reads = getLayoutReadListeners(types, ({ node, name }) => {
      if (renderPaths.at(-1)) context.report({ node, messageId: 'read-in-render', data: { name } });
    });
    return {
      ...reads,
      onCodePathStart(_path, node) {
        const runsInRender = renderPaths.at(-1) === true && Boolean(getInlineArrayCallbackMethod(node, types));
        renderPaths.push(runsInRender || isLitRenderMethod(node.parent, types));
      },
      onCodePathEnd() {
        renderPaths.pop();
      }
    };
  }
};

function isLitRenderMethod(method, types) {
  if (
    method?.type !== 'MethodDefinition' ||
    method.static ||
    method.kind !== 'method' ||
    getMemberName(method) !== 'render'
  ) {
    return false;
  }
  const declaration = types.nodes.get(method.parent.parent);
  return extendsLitElement(types.checker.getTypeAtLocation(declaration));
}

function extendsLitElement(type, seen = new Set()) {
  if (seen.has(type)) return false;
  seen.add(type);
  const symbol = type.getSymbol();
  if (
    symbol?.getName() === 'LitElement' &&
    symbol.declarations?.some(declaration => litElementDeclaration.test(declaration.getSourceFile().fileName))
  )
    return true;
  const bases = type.isIntersection() ? type.types : (type.getBaseTypes() ?? []);
  return bases.some(base => extendsLitElement(base, seen));
}
