// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import css from '@eslint/css';

import { getPackageName } from './utils.js';

const foundationsPackage = '@nvidia-elements/foundations';
const relativeStylesheet = /^\.{1,2}\/[^?#]+\.css(?:\?inline)?$/u;
const groupingRules = new Set(['container', 'layer', 'media', 'scope', 'starting-style', 'supports']);
const logicalSelectors = new Set(['is', 'where', 'not']);
const styleContainers = new Set([
  'ArrayExpression',
  'SpreadElement',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression'
]);

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallows duplicate default declarations in component stylesheets passed to useStyles.' },
    schema: [],
    messages: {
      'duplicate-box-sizing':
        'Remove `box-sizing: border-box` from {{file}}:{{line}} when it can use the Foundations reset.',
      'duplicate-host-display':
        'Remove `display: block` from `:host` in {{file}}:{{line}}. The Foundations reset supplies it.'
    }
  },
  create(context) {
    const { sourceCode } = context;
    const directory = dirname(context.physicalFilename);

    return {
      Program({ body }) {
        const imports = body.filter(node => node.type === 'ImportDeclaration' && node.importKind !== 'type');
        const baseStyleCalls = getBaseStyleCalls(imports, sourceCode, directory);
        if (!baseStyleCalls.size) return;

        const stylesheets = getStylesheets(imports, baseStyleCalls, { directory, sourceCode });
        for (const [path, { file, node, positions }] of stylesheets) {
          for (const { line, messageId } of getDuplicates(path, positions)) {
            context.report({ node, messageId, data: { file, line } });
          }
        }
      }
    };
  }
};

function getStylesheets(imports, calls, { directory, sourceCode }) {
  const stylesheets = new Map();
  for (const statement of imports) {
    if (!relativeStylesheet.test(statement.source.value)) continue;
    const positions = getStylesheetPositions(statement, sourceCode, calls);
    if (!positions.size) continue;

    const file = statement.source.value.replace(/\?inline$/u, '');
    const path = resolve(directory, file);
    const previous = stylesheets.get(path);
    if (previous) {
      previous.positions = previous.positions.union(positions);
    } else {
      stylesheets.set(path, { file, node: statement.source, positions });
    }
  }
  return stylesheets;
}

function getBaseStyleCalls(imports, sourceCode, directory) {
  const calls = new Set();
  for (const statement of imports) {
    if (!isBaseStylesImport(statement.source.value, directory)) continue;
    for (const variable of sourceCode.getDeclaredVariables(statement)) {
      const specifier = variable.defs[0].node;
      const namespace = specifier.type === 'ImportNamespaceSpecifier';
      if (!namespace && !isUseStylesSpecifier(specifier)) continue;
      for (const { identifier } of variable.references) {
        const call = getBaseStyleCall(identifier, namespace);
        if (call) calls.add(call);
      }
    }
  }
  return calls;
}

function isUseStylesSpecifier(specifier) {
  return (
    specifier.type === 'ImportSpecifier' && specifier.imported.name === 'useStyles' && specifier.importKind !== 'type'
  );
}

function isBaseStylesImport(specifier, directory) {
  if (specifier === `${foundationsPackage}/internal/styles`) return true;
  if (!specifier.startsWith('.')) return false;
  const path = resolve(directory, specifier);
  const styles = `${sep}${join('src', 'internal', 'styles')}${sep}`;
  return (
    (path.endsWith(`${styles}index.js`) || path.endsWith(`${styles}base.js`)) &&
    getPackageName(dirname(path)) === foundationsPackage
  );
}

function getBaseStyleCall(identifier, namespace) {
  const callee = namespace ? identifier.parent : identifier;
  if (namespace) {
    if (callee.type !== 'MemberExpression' || callee.object !== identifier) return;
    const member = callee.computed ? callee.property.value : callee.property.name;
    if (member !== 'useStyles') return;
  }
  const call = callee.parent;
  return call.type === 'CallExpression' && call.callee === callee ? call : undefined;
}

function getStylesheetPositions(statement, sourceCode, calls) {
  const binding = sourceCode
    .getDeclaredVariables(statement)
    .find(variable => variable.defs[0]?.node.type === 'ImportDefaultSpecifier');
  const positions = new Set();
  const visited = { only: new Set(), first: new Set(), later: new Set() };
  const staticAliases = new Map();

  function isStaticAlias(alias) {
    if (staticAliases.has(alias)) return staticAliases.get(alias);
    // Treat cycles as unknown while checking where the list can escape.
    staticAliases.set(alias, false);
    const declaration = alias.defs[0].node.parent;
    const safe = declaration.parent.type !== 'ExportNamedDeclaration' && alias.references.every(isStaticAliasUse);
    staticAliases.set(alias, safe);
    return safe;
  }

  function isStaticAliasUse({ identifier, init }) {
    if (init) return true;
    const { argument } = getStyleArgument(identifier);
    const parent = argument.parent;
    if (calls.has(parent) && parent.arguments.includes(argument)) return true;
    if (!isStyleAlias(parent, argument)) return false;
    const [alias] = sourceCode.getDeclaredVariables(parent);
    return isStaticAlias(alias);
  }

  function checkReference({ identifier }, initialPosition) {
    const { argument, position } = getStyleArgument(identifier, initialPosition);
    const parent = argument.parent;
    if (calls.has(parent) && parent.arguments.includes(argument)) positions.add(position);
    if (!isStyleAlias(parent, argument)) return;

    const [alias] = sourceCode.getDeclaredVariables(parent);
    if (visited[position].has(alias) || !isStaticAlias(alias)) return;
    visited[position].add(alias);
    for (const reference of alias.references) checkReference(reference, position);
  }

  for (const reference of binding?.references ?? []) checkReference(reference, 'only');
  return positions;
}

function getStyleArgument(identifier, initialPosition = 'only') {
  let argument = identifier;
  let position = initialPosition;
  while (styleContainers.has(argument.parent.type)) {
    const parent = argument.parent;
    if (parent.type === 'ArrayExpression' && position !== 'later') {
      if (parent.elements[0] !== argument) position = 'later';
      else if (parent.elements.length > 1) position = 'first';
    }
    argument = parent;
  }
  return { argument, position };
}

function isStyleAlias(node, argument) {
  return (
    node.type === 'VariableDeclarator' &&
    node.init === argument &&
    node.parent.kind === 'const' &&
    node.id.type === 'Identifier'
  );
}

function getDuplicates(path, positions) {
  if (positions.has('later')) return [];
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return [];
  const body = readFileSync(path, 'utf8');
  const result = css.languages.css.parse({ body, path }, { languageOptions: { tolerant: true } });
  if (!result.ok) return [];

  const nodes = result.ast.children;
  const duplicates = [];
  if (!hasStyleOverride(nodes, 'box-sizing', 'border-box')) {
    // Another stylesheet can change the value inherited by shadow descendants.
    const checkDescendants = !positions.has('first');
    collectDuplicateBorderBox(nodes, duplicates, { checkDescendants, insideRule: false });
  }
  if (!hasHostDisplayOverride(nodes)) collectDuplicateHostDisplay(nodes, duplicates);
  return duplicates;
}

function collectDuplicateBorderBox(nodes, duplicates, scope) {
  for (const node of nodes) {
    if (node.type === 'Rule') {
      if (canCheckBoxSizingRule(node, scope.checkDescendants)) {
        collectDuplicateBorderBox(node.block.children, duplicates, { ...scope, insideRule: true });
      }
    } else if (node.type === 'Atrule' && node.block && groupingRules.has(node.name.toLowerCase())) {
      collectDuplicateBorderBox(node.block.children, duplicates, scope);
    } else if (scope.insideRule && isKeywordDeclaration(node, 'box-sizing', 'border-box') && !node.important) {
      duplicates.push({ line: node.loc.start.line, messageId: 'duplicate-box-sizing' });
    }
  }
}

function canCheckBoxSizingRule(node, checkDescendants) {
  const selectors = getSelectors(node);
  if (!selectors.length) return false;
  return checkDescendants ? !selectors.some(escapesBoxSizingReset) : selectors.every(isPlainHost);
}

function escapesBoxSizingReset(node) {
  if (node.type === 'Raw') return true;
  if (node.type === 'PseudoElementSelector') return !['before', 'after'].includes(node.name.toLowerCase());
  return node.children?.some(escapesBoxSizingReset) ?? false;
}

function collectDuplicateHostDisplay(nodes, duplicates) {
  for (const node of nodes) {
    const selectors = getSelectors(node);
    if (selectors.length !== 1 || !isPlainHost(selectors[0])) continue;

    for (const declaration of node.block.children) {
      if (isKeywordDeclaration(declaration, 'display', 'block') && !declaration.important) {
        duplicates.push({ line: declaration.loc.start.line, messageId: 'duplicate-host-display' });
      }
    }
  }
}

function hasHostDisplayOverride(nodes) {
  return nodes.some(node => {
    if (node.type === 'Atrule') return hasHostDisplayOverride(node.block?.children ?? []);
    return getSelectors(node).some(canTargetHost) && hasStyleOverride(node.block.children, 'display', 'block');
  });
}

function canTargetHost(selector) {
  if (selector.type !== 'Selector') return false;
  const subject = selector.children.slice(selector.children.findLastIndex(node => node.type === 'Combinator') + 1);
  return !subject.some(node => node.type === 'PseudoElementSelector') && subject.some(containsHostSelector);
}

function containsHostSelector(node) {
  if (node.type !== 'PseudoClassSelector') return false;
  const name = node.name.toLowerCase();
  if (name === 'host') return true;
  if (!logicalSelectors.has(name)) return false;
  return node.children?.some(list => list.type === 'SelectorList' && list.children.some(canTargetHost)) ?? false;
}

function hasStyleOverride(nodes, property, keyword) {
  return nodes.some(node => {
    if (node.block?.children) return hasStyleOverride(node.block.children, property, keyword);
    if (node.type !== 'Declaration') return false;
    const name = node.property.toLowerCase();
    return name === 'all' || (name === property && !isKeywordDeclaration(node, property, keyword));
  });
}

function getSelectors(node) {
  return node.type === 'Rule' && node.prelude?.type === 'SelectorList' ? node.prelude.children : [];
}

function isPlainHost(selector) {
  if (selector.type !== 'Selector' || selector.children.length !== 1) return false;
  const [subject] = selector.children;
  return subject.type === 'PseudoClassSelector' && subject.name.toLowerCase() === 'host' && !subject.children;
}

function isKeywordDeclaration(node, property, keyword) {
  if (node.type !== 'Declaration' || node.property.toLowerCase() !== property || node.value.children?.length !== 1)
    return false;
  const [value] = node.value.children;
  return value.type === 'Identifier' && value.name.toLowerCase() === keyword;
}
