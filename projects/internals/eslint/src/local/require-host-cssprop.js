import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import css from '@eslint/css';

import { getClassJSDocTags, getComponentTag, getStaticClassProperty } from './component-jsdoc.js';

const themeOrPrivateProperty = /^--(?:_|nve-(?:ref|sys)-)/u;
const excludedProperties = [
  // interaction internals
  '--state-color-base',
  // grid internals
  '--grid-auto-columns',
  '--grid-template-column',
  '--grid-auto-flow'
];
const groupingRules = new Set(['container', 'layer', 'media', 'scope', 'starting-style', 'supports']);
const litModules = new Set(['lit', 'lit-element']);
const expressionWrappers = new Set(['TSAsExpression', 'TSSatisfiesExpression']);

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Requires public CSS custom properties declared on :host to have component @cssprop tags.' },
    schema: [],
    messages: {
      'missing-cssprop': 'Add a `@cssprop {{name}}` tag for the custom property declared on `:host` in {{source}}.'
    }
  },
  create(context) {
    const { sourceCode } = context;
    const directory = dirname(context.physicalFilename);
    const sources = getStyleImports(sourceCode.ast.body);
    const propertiesByFile = new Map();

    return {
      ClassDeclaration(node) {
        const styles = getStaticClassProperty(node, 'styles')?.value;
        if (!styles) return;
        const tags = getClassJSDocTags(sourceCode, node);
        if (!tags.some(tag => tag.tag === 'element') && !getComponentTag(node)) return;
        const documented = new Set(tags.filter(tag => tag.tag === 'cssprop').map(tag => tag.name));
        const styleSources = getStyleSources(styles, sources);
        for (const [name, source] of getPropertiesBySource(styleSources, directory, propertiesByFile)) {
          if (documented.has(name)) continue;
          context.report({ node: node.id ?? node, messageId: 'missing-cssprop', data: { name, source } });
        }
      }
    };
  }
};

function getStyleImports(statements) {
  const files = new Map();
  const tags = new Set();
  for (const statement of statements) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    const path = statement.source.value;
    if (/^\.{1,2}\/[^?#]+\.css(?:\?inline)?$/u.test(path)) {
      const binding = statement.specifiers.find(specifier => specifier.type === 'ImportDefaultSpecifier');
      if (binding) files.set(binding.local.name, path.replace(/\?inline$/u, ''));
    } else if (litModules.has(path)) {
      for (const specifier of statement.specifiers) {
        if (specifier.type === 'ImportSpecifier' && specifier.imported.name === 'css') tags.add(specifier.local.name);
      }
    }
  }
  return { files, tags };
}

function getStyleSources(node, imports) {
  if (!node) return [];
  if (node.type === 'Identifier') {
    const file = imports.files.get(node.name);
    return file ? [{ file }] : [];
  }
  if (node.type === 'CallExpression') return node.arguments.flatMap(argument => getStyleSources(argument, imports));
  if (node.type === 'ArrayExpression') return node.elements.flatMap(element => getStyleSources(element, imports));
  if (node.type === 'TaggedTemplateExpression') return getInlineStyles(node, imports.tags);
  return expressionWrappers.has(node.type) ? getStyleSources(node.expression, imports) : [];
}

function getInlineStyles(node, tags) {
  if (node.tag.type !== 'Identifier' || !tags.has(node.tag.name) || node.quasi.expressions.length) return [];
  const text = node.quasi.quasis[0].value.cooked;
  return text == null ? [] : [{ text }];
}

function getPropertiesBySource(sources, directory, propertiesByFile) {
  const properties = new Map();
  for (const source of sources) {
    const sourceProperties = source.file
      ? getFileProperties(directory, source.file, propertiesByFile)
      : getHostProperties(source.text, 'inline CSS');
    for (const name of sourceProperties) {
      if (!properties.has(name)) properties.set(name, source.file ?? 'inline CSS');
    }
  }
  return properties;
}

function getFileProperties(directory, file, propertiesByFile) {
  const path = resolve(directory, file);
  if (!propertiesByFile.has(path)) {
    const text = statSync(path, { throwIfNoEntry: false })?.isFile() ? readFileSync(path, 'utf8') : '';
    propertiesByFile.set(path, getHostProperties(text, path));
  }
  return propertiesByFile.get(path);
}

function getHostProperties(text, path) {
  const result = css.languages.css.parse({ body: text, path });
  const properties = new Set();
  if (result.ok) collectHostProperties(result.ast.children, properties, false);
  return properties;
}

function collectHostProperties(nodes, properties, parentIsHost) {
  for (const node of nodes) {
    if (node.type === 'Rule') {
      collectHostProperties(node.block.children, properties, targetsHost(node.prelude, parentIsHost));
    } else if (node.type === 'Atrule' && node.block && groupingRules.has(node.name.toLowerCase())) {
      collectHostProperties(node.block.children, properties, parentIsHost);
    } else if (node.type === 'Declaration' && parentIsHost && isPublicProperty(node.property)) {
      properties.add(node.property);
    }
  }
}

function isPublicProperty(name) {
  return name.startsWith('--') && !themeOrPrivateProperty.test(name) && !excludedProperties.includes(name);
}

function targetsHost(prelude, parentIsHost) {
  if (prelude?.type !== 'SelectorList') return false;
  return prelude.children.some(selector => {
    const subject = selector.children.slice(selector.children.findLastIndex(node => node.type === 'Combinator') + 1);
    return (
      !subject.some(node => node.type === 'PseudoElementSelector') &&
      subject.some(
        node =>
          (node.type === 'PseudoClassSelector' && node.name.toLowerCase() === 'host') ||
          (parentIsHost && node.type === 'NestingSelector')
      )
    );
  });
}
