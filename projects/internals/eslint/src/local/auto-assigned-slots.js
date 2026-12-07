import ts from 'typescript';

const nonImplementationFile = /(?:\/src\/(?:test|tests|__tests__|vendor)\/|\.(?:test|examples)\.)/u;

export function hasAutoAssignedSlot(sourceCode, parentTag, name) {
  const { program, esTreeNodeToTSNodeMap } = sourceCode.parserServices;
  if (!program) {
    const sourceFile = esTreeNodeToTSNodeMap?.get(sourceCode.ast);
    return sourceFile && sourceAssignsSlot(sourceFile, parentTag, name);
  }

  return program.getRootFileNames().some(fileName => {
    const sourceFile = program.getSourceFile(fileName);
    return sourceFile && sourceAssignsSlot(sourceFile, parentTag, name);
  });
}

function sourceAssignsSlot(sourceFile, parentTag, name) {
  if (sourceFile.isDeclarationFile || nonImplementationFile.test(sourceFile.fileName)) return false;
  if (!sourceFile.text.includes(parentTag) || !sourceFile.text.includes('slot')) return false;

  const { statements } = sourceFile;
  const decorators = getHostAttrImports(statements);
  return statements.some(
    statement =>
      ts.isClassDeclaration(statement) &&
      getParentTags(statement).includes(parentTag) &&
      getAssignedSlot(statement, decorators) === name
  );
}

function getParentTags(component) {
  const metadata = component.members.find(
    member => ts.isPropertyDeclaration(member) && hasName(member, 'metadata') && isStatic(member)
  )?.initializer;
  if (!metadata || !ts.isObjectLiteralExpression(metadata)) return [];

  const tag = getMetadataProperty(metadata, 'tag');
  if (!isElementsTag(tag)) return [];

  const parents = getMetadataProperty(metadata, 'parents');
  return parents && ts.isArrayLiteralExpression(parents)
    ? parents.elements.filter(isElementsTag).map(tag => tag.text)
    : [];
}

function getMetadataProperty(metadata, name) {
  return metadata.properties.find(property => ts.isPropertyAssignment(property) && hasName(property, name))
    ?.initializer;
}

function isElementsTag(node) {
  return node && ts.isStringLiteralLike(node) && node.text.startsWith('nve-');
}

function getHostAttrImports(statements) {
  const decorators = new Set();
  for (const statement of statements.filter(ts.isImportDeclaration)) {
    if (statement.moduleSpecifier.text !== '@nvidia-elements/core/internal' || statement.importClause?.isTypeOnly)
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const { propertyName, name, isTypeOnly } of bindings.elements) {
      if (!isTypeOnly && (propertyName ?? name).text === 'hostAttr') decorators.add(name.text);
    }
  }
  return decorators;
}

function getAssignedSlot(component, decorators) {
  const slot = component.members.find(
    member => ts.isPropertyDeclaration(member) && hasName(member, 'slot') && !isStatic(member)
  );
  const callback = component.members.find(
    member => ts.isMethodDeclaration(member) && hasName(member, 'connectedCallback') && !isStatic(member)
  );

  const assignment = callback?.body?.statements.findLast(isSlotAssignment)?.expression;
  if (assignment) return ts.isStringLiteralLike(assignment.right) ? assignment.right.text : undefined;

  if (slot?.initializer && ts.isStringLiteralLike(slot.initializer)) {
    const reflectsSlot = ts
      .getDecorators(slot)
      ?.some(
        ({ expression }) =>
          ts.isCallExpression(expression) &&
          ts.isIdentifier(expression.expression) &&
          decorators.has(expression.expression.text) &&
          expression.arguments.length === 0
      );
    if (reflectsSlot) return slot.initializer.text;
  }
}

function isSlotAssignment(statement) {
  if (!ts.isExpressionStatement(statement) || !ts.isBinaryExpression(statement.expression)) return false;
  const { left, operatorToken } = statement.expression;
  return (
    operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(left) &&
    left.expression.kind === ts.SyntaxKind.ThisKeyword &&
    left.name.text === 'slot'
  );
}

function isStatic(member) {
  return member.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.StaticKeyword);
}

function hasName(member, name) {
  return member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)) && member.name.text === name;
}
