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
  return hasStandardMemberType(types, types.checker.getTypeAtLocation(node), name, library, owners);
}

function hasStandardMemberType(types, type, name, library, owners) {
  const receiverType = types.checker.getNonNullableType(type);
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
  const readProperty = node => {
    const name = getMemberName(node);
    if (!geometryProperties.has(name)) return;
    const type = getObjectPatternType(types, node.parent);
    if (type && hasStandardMemberType(types, type, name, domLibrary)) onRead({ node, name });
  };

  return {
    'MemberExpression:exit'(node) {
      const parent = node.parent;
      const property = parent.type === 'AssignmentPattern' && parent.left === node ? parent.parent : parent;
      if (
        property.type === 'Property' &&
        property.parent.type === 'ObjectPattern' &&
        getPropertyTarget(property) === node
      ) {
        // Evaluating a member assignment target can have effects before the source property is read.
        readProperty(property);
        return;
      }
      const name = getMemberName(node);
      if (!geometryProperties.has(name) || isWriteTarget(node)) return;
      if (hasDomMember(types, node.object, name)) onRead({ node, name });
    },
    'CallExpression:exit'(node) {
      const callee = node.callee;
      const name = getMemberName(callee);
      if (geometryMethods.has(name) && hasDomMember(types, callee.object, name)) onRead({ node, name });
    },
    'ObjectPattern > Property > *.key:exit'(key) {
      const property = key.parent;
      // The source property is read after its key is evaluated and before any default value.
      if (getPropertyTarget(property).type !== 'MemberExpression') readProperty(property);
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

function getPropertyTarget(property) {
  const { value } = property;
  return value.type === 'AssignmentPattern' ? value.left : value;
}

function getObjectPatternType(types, pattern) {
  const parent = pattern.parent;
  if (parent.type === 'VariableDeclarator' && parent.init) {
    const source = types.nodes.get(parent.init);
    return source && types.checker.getTypeAtLocation(source);
  }
  const loop = parent.type === 'VariableDeclarator' ? parent.parent.parent : parent;
  if (loop.type === 'ForOfStatement' && isEmptyArray(loop.right)) return;

  const node = types.nodes.get(pattern);
  if (!node) return;
  // Binding patterns carry their contextual type. Assignment patterns need the type of their source.
  return parent.type === 'AssignmentExpression' || parent.type === 'ForOfStatement'
    ? types.checker.getTypeOfAssignmentPattern(node)
    : types.checker.getTypeAtLocation(node);
}

function isEmptyArray(node) {
  while (
    node.type === 'TSAsExpression' ||
    node.type === 'TSTypeAssertion' ||
    node.type === 'TSSatisfiesExpression' ||
    node.type === 'TSNonNullExpression'
  ) {
    node = node.expression;
  }
  return node.type === 'ArrayExpression' && node.elements.length === 0;
}
