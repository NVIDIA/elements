import {
  getInlineArrayCallbackMethod,
  getLayoutReadListeners,
  getMemberName,
  getTypeInformation,
  hasDomMember
} from './dom-layout.js';

const domMutationOwners = new Set(['Node', 'Element', 'ParentNode', 'ChildNode', 'CharacterData', 'ShadowRoot']);
const domMutationMethods = new Set([
  'after',
  'append',
  'appendChild',
  'before',
  'insertAdjacentElement',
  'insertAdjacentHTML',
  'insertAdjacentText',
  'insertBefore',
  'prepend',
  'remove',
  'removeAttribute',
  'removeChild',
  'replaceChild',
  'replaceChildren',
  'replaceWith',
  'setAttribute',
  'toggleAttribute'
]);
const domMutationProperties = new Set([
  'className',
  'hidden',
  'id',
  'innerHTML',
  'innerText',
  'outerHTML',
  'textContent'
]);
const cssMutationMethods = new Set(['removeProperty', 'setProperty']);
const classListMethods = new Set(['add', 'remove', 'replace', 'toggle']);
const geometryStyles = new Set([
  'blockSize',
  'bottom',
  'boxSizing',
  'columnGap',
  'cssText',
  'display',
  'flex',
  'flexBasis',
  'flexDirection',
  'flexWrap',
  'fontSize',
  'gap',
  'grid',
  'gridAutoFlow',
  'gridTemplate',
  'gridTemplateColumns',
  'gridTemplateRows',
  'height',
  'inlineSize',
  'inset',
  'insetBlock',
  'insetInline',
  'left',
  'lineHeight',
  'margin',
  'marginBlock',
  'marginInline',
  'maxBlockSize',
  'maxHeight',
  'maxInlineSize',
  'maxWidth',
  'minBlockSize',
  'minHeight',
  'minInlineSize',
  'minWidth',
  'overflow',
  'overflowX',
  'overflowY',
  'padding',
  'paddingBlock',
  'paddingInline',
  'position',
  'right',
  'rowGap',
  'top',
  'whiteSpace',
  'width',
  'writingMode'
]);

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    name: 'no-layout-read-after-dom-write',
    docs: {
      description: 'Flags geometry reads that can force synchronous rendering work after a DOM write.',
      category: 'Performance',
      recommended: false
    },
    schema: [],
    messages: {
      'read-after-write':
        '`{{read}}` can force synchronous rendering after `{{write}}` on line {{line}}. Batch measurements before DOM writes where possible.'
    }
  },
  create(context) {
    const types = getTypeInformation(context);
    if (!types) return {};

    const flows = [];
    const callbacks = new WeakMap();
    const patterns = new WeakMap();
    const add = (event, patternPaths) => {
      const flow = flows.at(-1);
      let index = 0;
      for (const segment of flow.active) {
        const events = flow.events.get(segment) ?? [];
        if (patternPaths) {
          // ESLint can track multiple continuations through a finally block.
          const pattern = (patternPaths[index++] ??= {});
          events.push({ ...event, pattern });
        } else {
          events.push(event);
        }
        flow.events.set(segment, events);
      }
    };
    const addPatternPhase = (node, phase) => {
      const paths = patterns.get(node);
      if (paths) add({ phase }, paths);
    };
    const reads = getLayoutReadListeners(types, read => add({ read }));
    return {
      ...reads,
      onCodePathStart(path) {
        flows.push({ path, active: new Set(), events: new Map() });
      },
      onCodePathSegmentStart(segment) {
        flows.at(-1).active.add(segment);
      },
      onCodePathSegmentEnd(segment) {
        flows.at(-1).active.delete(segment);
      },
      onCodePathEnd(_path, node) {
        const flow = flows.pop();
        if (!flow.events.size) return;
        if (getInlineArrayCallbackMethod(node, types) === 'forEach') callbacks.set(node, flow);
        else reportReads(context, buildFlow(flow).entry);
      },
      ':matches(ObjectPattern, ArrayPattern)'(node) {
        const parent = node.parent;
        if (
          !(parent.type === 'VariableDeclarator' && parent.init) &&
          !((parent.type === 'AssignmentExpression' || parent.type === 'AssignmentPattern') && parent.left === node)
        )
          return;
        patterns.set(node, []);
        addPatternPhase(node, 'start');
      },
      ':matches(ObjectPattern, ArrayPattern):exit'(node) {
        addPatternPhase(node, 'end');
      },
      'VariableDeclarator:exit'(node) {
        addPatternPhase(node.id, 'apply');
      },
      'AssignmentPattern:exit'(node) {
        addPatternPhase(node.left, 'apply');
      },
      'CallExpression:exit'(node) {
        reads['CallExpression:exit'](node);
        const iteration = callbacks.get(node.arguments[0]);
        if (iteration) add({ iteration });
        const name = getMutationMethod(node, types);
        if (name) add({ write: { node, name } });
      },
      'AssignmentExpression:exit'(node) {
        addPatternPhase(node.left, 'apply');
        const name = getMutationProperty(node.left, types);
        if (name) add({ write: { node, name } });
      }
    };
  }
};

function isDomAccessor(types, node, name) {
  return getMemberName(node) === name && hasDomMember(types, node.object, name);
}

function getMutationMethod(node, types) {
  const { callee } = node;
  if (callee.type !== 'MemberExpression') return;
  const name = getMemberName(callee);
  if (classListMethods.has(name) && isDomAccessor(types, callee.object, 'classList')) return `classList.${name}`;
  if (domMutationMethods.has(name) && hasDomMember(types, callee.object, name, domMutationOwners)) return name;
  if (
    cssMutationMethods.has(name) &&
    isDomAccessor(types, callee.object, 'style') &&
    hasDomMember(types, callee.object, name) &&
    isGeometryStyleArgument(node.arguments[0])
  ) {
    return `style.${name}`;
  }
}

function isGeometryStyleArgument(argument) {
  if (argument?.type !== 'Literal' || typeof argument.value !== 'string') return false;
  return (
    argument.value.startsWith('--') ||
    geometryStyles.has(argument.value.replace(/-([a-z])/gu, (_match, letter) => letter.toUpperCase()))
  );
}

function getMutationProperty(node, types) {
  if (node.type !== 'MemberExpression') return;
  const name = getMemberName(node);
  if (domMutationProperties.has(name) && hasDomMember(types, node.object, name)) return name;
  if (geometryStyles.has(name) && isDomAccessor(types, node.object, 'style') && hasDomMember(types, node.object, name))
    return `style.${name}`;
}

function createBlock() {
  return { events: [], next: [] };
}

function connectPatternPhase(current, phase, pattern) {
  const next = createBlock();
  // ESLint visits the pattern first. Route execution through the source before the pattern's own branches.
  switch (phase) {
    case 'start':
      current.next.push(pattern.skip);
      pattern.entry.next.push(next);
      break;
    case 'end':
      current.next.push(pattern.end);
      pattern.skip.next.push(next);
      break;
    case 'apply':
      current.next.push(pattern.entry);
      pattern.end.next.push(next);
      break;
  }
  return next;
}

function buildFlow({ path, events }) {
  const blocks = new Map();
  const patterns = new Map();
  const returns = [];
  const returned = new Set(path.returnedSegments);
  path.traverseSegments(segment => {
    if (segment.reachable) blocks.set(segment, createBlock());
  });

  for (const [segment, block] of blocks) {
    let current = block;
    for (const event of events.get(segment) ?? []) {
      if (event.pattern) {
        const pattern = patterns.get(event.pattern) ?? {
          entry: createBlock(),
          skip: createBlock(),
          end: createBlock()
        };
        patterns.set(event.pattern, pattern);
        current = connectPatternPhase(current, event.phase, pattern);
        continue;
      }
      if (!event.iteration) {
        current.events.push(event);
        continue;
      }
      // An array can be empty, and every normal callback return can start another iteration.
      const { entry, returns: callbackReturns } = buildFlow(event.iteration);
      const after = createBlock();
      current.next.push(entry, after);
      for (const end of callbackReturns) end.next.push(entry, after);
      current = after;
    }
    for (const next of segment.nextSegments) {
      if (blocks.has(next)) current.next.push(blocks.get(next));
    }
    if (returned.has(segment)) returns.push(current);
  }
  return { entry: blocks.get(path.initialSegment), returns };
}

function reportReads(context, entry) {
  const reported = new Set();
  const visitedClean = new Set();
  const visitedDirty = new Set();
  const pending = [{ block: entry, write: undefined }];
  while (pending.length) {
    const { block, write } = pending.pop();
    const visited = write ? visitedDirty : visitedClean;
    if (visited.has(block)) continue;
    visited.add(block);
    let precedingWrite = write;
    for (const event of block.events) {
      if (event.write) precedingWrite = event.write;
      else {
        reportRead(context, reported, event.read, precedingWrite);
        precedingWrite = undefined;
      }
    }
    for (const next of block.next) pending.push({ block: next, write: precedingWrite });
  }
}

function reportRead(context, reported, read, write) {
  if (!write || reported.has(read.node)) return;
  reported.add(read.node);
  context.report({
    node: read.node,
    messageId: 'read-after-write',
    data: { read: read.name, write: write.name, line: write.node.loc.start.line }
  });
}
