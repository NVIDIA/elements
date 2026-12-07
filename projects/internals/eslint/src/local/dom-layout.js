const geometryProperties = new Set([
  'clientHeight',
  'clientLeft',
  'clientTop',
  'clientWidth',
  'offsetHeight',
  'offsetLeft',
  'offsetParent',
  'offsetTop',
  'offsetWidth',
  'scrollHeight',
  'scrollWidth'
]);
const geometryMethods = new Set(['getBoundingClientRect', 'getClientRects']);
const domLibrary = /[/\\]lib\.dom\.d\.ts$/u;
const arrayLibrary = /[/\\]lib\.es(?:5|2015\.core|2019\.array|2023\.array)\.d\.ts$/u;
const arrayOwners = new Set(['Array', 'ReadonlyArray']);
const arrayCallbackMethods = new Set([
  'every',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'reduceRight',
  'some',
  'sort',
  'toSorted'
]);

export function getMemberName(node) {
  if (node.type !== 'MemberExpression' && node.type !== 'Property' && node.type !== 'MethodDefinition') return;
  const key = node.type === 'MemberExpression' ? node.property : node.key;
  if (!node.computed && key.type === 'Identifier') return key.name;
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value;
}

export function getTypeInformation(context) {
  const services = context.sourceCode.parserServices;
  if (!services?.program || !services.esTreeNodeToTSNodeMap) return;
  return {
    program: services.program,
    checker: services.program.getTypeChecker(),
    nodes: services.esTreeNodeToTSNodeMap
  };
}

function hasStandardMember(types, receiver, name, library, owners) {
  const node = types.nodes.get(receiver);
  if (!node) return false;
  const receiverType = types.checker.getNonNullableType(types.checker.getTypeAtLocation(node));
  const declarations = types.checker.getPropertyOfType(receiverType, name)?.declarations;
  return (
    !!declarations?.length &&
    declarations.every(declaration => {
      const source = declaration.getSourceFile();
      return (
        types.program.isSourceFileDefaultLibrary(source) &&
        library.test(source.fileName) &&
        (!owners || owners.has(declaration.parent?.name?.text))
      );
    })
  );
}

export function hasDomMember(types, receiver, name, owners) {
  return hasStandardMember(types, receiver, name, domLibrary, owners);
}

export function getInlineArrayCallbackMethod(node, types) {
  if (node.type !== 'ArrowFunctionExpression' && node.type !== 'FunctionExpression') return;
  if (node.async || node.generator) return;
  const call = node.parent;
  if (call.type !== 'CallExpression' || call.arguments[0] !== node) return;
  const name = getMemberName(call.callee);
  if (arrayCallbackMethods.has(name) && hasStandardMember(types, call.callee.object, name, arrayLibrary, arrayOwners)) {
    return name;
  }
}

export function getLayoutReadListeners(types, onRead) {
  return {
    'MemberExpression:exit'(node) {
      const name = getMemberName(node);
      if (!geometryProperties.has(name) || isWriteTarget(node)) return;
      if (hasDomMember(types, node.object, name)) onRead({ node, name });
    },
    'CallExpression:exit'(node) {
      const callee = node.callee;
      const name = getMemberName(callee);
      if (geometryMethods.has(name) && hasDomMember(types, callee.object, name)) onRead({ node, name });
    },
    'VariableDeclarator:exit'(node) {
      readObjectPattern(node.id, node.init, types, onRead);
    },
    'AssignmentExpression:exit'(node) {
      readObjectPattern(node.left, node.right, types, onRead);
    }
  };
}

function isWriteTarget(node) {
  const parent = node.parent;
  return (
    (parent.type === 'AssignmentExpression' && parent.left === node && parent.operator === '=') ||
    (parent.type === 'UnaryExpression' && parent.operator === 'delete')
  );
}

function readObjectPattern(pattern, value, types, onRead) {
  if (pattern.type !== 'ObjectPattern' || !value) return;
  for (const property of pattern.properties) {
    if (property.type !== 'Property' || property.value.type !== 'Identifier') continue;
    const name = getMemberName(property);
    if (geometryProperties.has(name) && hasDomMember(types, value, name)) onRead({ node: property, name });
  }
}
