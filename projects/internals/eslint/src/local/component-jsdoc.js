import { parseComment } from 'eslint-plugin-jsdoc/iterateJsdoc.js';

export function getClassJSDocTags(sourceCode, node) {
  const { parent } = node;
  const declaration =
    parent.type === 'ExportNamedDeclaration' || parent.type === 'ExportDefaultDeclaration' ? parent : node;
  const decorator = node.decorators?.[0];
  const start = decorator && decorator.range[0] < declaration.range[0] ? decorator : declaration;
  return sourceCode
    .getCommentsBefore(start)
    .filter(comment => comment.type === 'Block' && comment.value.startsWith('*') && !comment.value.startsWith('**'))
    .flatMap(comment => parseComment(comment, '').tags.map(tag => ({ ...tag, comment })));
}

export function getStaticClassProperty(node, name) {
  return node.body.body.find(
    member => member.type === 'PropertyDefinition' && member.static && !member.computed && member.key.name === name
  );
}

export function getComponentTag(node) {
  const metadata = getStaticClassProperty(node, 'metadata')?.value;
  if (metadata?.type !== 'ObjectExpression') return;
  const tag = metadata.properties.find(property => property.type === 'Property' && property.key.name === 'tag');
  if (tag?.value.type === 'Literal' && typeof tag.value.value === 'string' && tag.value.value.startsWith('nve-')) {
    return tag.value.value;
  }
}
