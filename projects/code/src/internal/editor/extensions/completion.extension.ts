// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  autocompletion,
  insertCompletionText,
  snippet,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult
} from '@codemirror/autocomplete';
import { EditorState, type ChangeDesc, type Extension } from '@codemirror/state';
import type { CompletionItem, CompletionList, Range } from 'vscode-languageserver-protocol';
import { fromRange, toPosition } from '../../lsp/positions.js';
import type { EditorEngine } from '../editor-engine.js';
import type { CodeLanguageService } from '../types.js';

export const start = startCompletion;

/** Adds local language services alongside native language and remote LSP completion sources. */
export function completionExtensions(engine: EditorEngine): Extension {
  return [
    ...[...engine.services.languageServices.entries()]
      .filter(([, service]) => service.completion)
      .map(([key, service]) => {
        const autocomplete = (context: CompletionContext) => complete(engine, { key, service }, context);
        return EditorState.languageData.of(() => [{ autocomplete }]);
      }),
    autocompletion()
  ];
}

async function complete(
  engine: EditorEngine,
  registration: { readonly key: object; readonly service: CodeLanguageService },
  context: CompletionContext
): Promise<CompletionResult | null> {
  const { key, service } = registration;
  const abort = new AbortController();
  context.addEventListener('abort', () => abort.abort(), { onDocChange: true });
  const snapshot = engine.session.snapshot;
  const current = () =>
    engine.current &&
    engine.view === context.view &&
    !abort.signal.aborted &&
    engine.session.snapshot.revision === snapshot.revision &&
    engine.services.languageServices.get(key) === service;
  const position = toPosition(context.state.doc, context.pos);
  if (!position) return null;
  try {
    const result = await service.completion?.(
      { textDocument: { uri: snapshot.uri }, position, context: { triggerKind: 1 } },
      { provider: engine.host.editingAnalysisProvider, snapshot, signal: abort.signal }
    );
    if (!result || !current()) return null;
    const list = 'items' in result ? result : { isIncomplete: false, items: [...result] };
    return candidates(context, list);
  } catch (error) {
    if (current()) engine.host.reportError(error);
    return null;
  }
}

type CompletionApplication = string | ReturnType<typeof snippet>;
interface AdditionalEdits {
  readonly index: number;
  readonly item: CompletionItem;
  readonly apply: CompletionApplication;
}

function candidates(context: CompletionContext, list: CompletionList): CompletionResult | null {
  const defaults = list.itemDefaults;
  const first = list.items[0];
  const offsets = first ? completionRange(context, first, defaults) : null;
  if (!offsets) return null;
  const { from, to } = offsets;
  const options: Completion[] = [];
  const extraEdits: AdditionalEdits[] = [];
  for (const item of list.items) {
    const itemOffsets = completionRange(context, item, defaults);
    if (!itemOffsets || itemOffsets.from !== from || itemOffsets.to !== to) continue;
    if (!validAdditionalEdits(context, item, itemOffsets)) continue;
    const option = completionOption(item, defaults);
    if (item.additionalTextEdits?.length) extraEdits.push({ index: options.length, item, apply: option.apply });
    options.push(option);
  }
  return attachAdditionalEdits(context, { from, to, options }, { edits: extraEdits });
}

function completionOption(
  item: CompletionItem,
  defaults: CompletionList['itemDefaults']
): Completion & { apply: CompletionApplication } {
  return {
    label: item.filterText ?? item.label,
    displayLabel: item.label,
    detail: item.detail,
    type: completionKinds[item.kind ?? 0],
    sortText: item.sortText,
    apply: insertion(item, defaults),
    info: typeof item.documentation === 'string' ? item.documentation : item.documentation?.value
  };
}

function insertion(item: CompletionItem, defaults: CompletionList['itemDefaults']): CompletionApplication {
  const text = item.textEdit?.newText ?? item.textEditText ?? item.insertText ?? item.label;
  return (item.insertTextFormat ?? defaults?.insertTextFormat) === 2 ? snippet(snippetTemplate(text)) : text;
}

function snippetTemplate(text: string): string {
  return text
    .replace(/\\\$\{/g, '$\\{')
    .replace(
      /\\([$}\\])|\$(\d+)/g,
      (_match, escaped: string | undefined, field: string | undefined) => escaped ?? `\${${field}}`
    );
}

function completionRange(context: CompletionContext, item: CompletionItem, defaults: CompletionList['itemDefaults']) {
  const range = replacementRange(item, defaults?.editRange);
  if (range) return fromRange(context.state.doc, range);
  return context.state.wordAt(context.pos) ?? { from: context.pos, to: context.pos };
}

function attachAdditionalEdits(
  context: CompletionContext,
  result: CompletionResult,
  state: { readonly edits: readonly AdditionalEdits[]; readonly changes?: ChangeDesc }
): CompletionResult {
  const { edits: extraEdits, changes } = state;
  if (!extraEdits.length) return result;
  const options = result.options.slice();
  for (const extra of extraEdits) {
    options[extra.index] = {
      ...options[extra.index]!,
      apply: withAdditionalEdits(context, { ...extra, changes })
    };
  }
  return {
    ...result,
    options,
    map: (mapped, next) =>
      attachAdditionalEdits(context, mapped, { edits: extraEdits, changes: changes ? changes.composeDesc(next) : next })
  };
}

function replacementRange(
  item: CompletionItem,
  fallback: NonNullable<CompletionList['itemDefaults']>['editRange']
): Range | undefined {
  if (item.textEdit) return 'range' in item.textEdit ? item.textEdit.range : item.textEdit.insert;
  return fallback && ('insert' in fallback ? fallback.insert : fallback);
}

function withAdditionalEdits(
  context: CompletionContext,
  operation: AdditionalEdits & { readonly changes?: ChangeDesc }
): Completion['apply'] {
  const { item, apply: main, changes: mapped } = operation;
  // eslint-disable-next-line max-params -- Native CodeMirror completion applications receive four arguments.
  return (view, completion, from, to) => {
    const changes = additionalChanges(context, item, mapped);
    if (!changes) return;
    if (typeof main === 'function') {
      main(
        {
          state: view.state,
          dispatch: transaction => view.dispatch(view.state.update(transaction, { changes }))
        },
        completion,
        from,
        to
      );
    } else {
      view.dispatch(view.state.update(insertCompletionText(view.state, main, from, to), { changes }));
    }
  };
}

function validAdditionalEdits(
  context: CompletionContext,
  item: CompletionItem,
  replacement: { from: number; to: number }
): boolean {
  const additional = (item.additionalTextEdits ?? []).map(edit => fromRange(context.state.doc, edit.range));
  if (additional.some(range => !range)) return false;
  const ranges = [replacement, ...additional.filter(range => range !== null)].sort(
    (first, second) => first.from - second.from
  );
  return ranges.every((range, index) => {
    const previous = ranges[index - 1];
    return !previous || (previous.to <= range.from && previous.from !== range.from);
  });
}

function additionalChanges(context: CompletionContext, item: CompletionItem, mapped?: ChangeDesc) {
  const changes = [];
  for (const edit of item.additionalTextEdits ?? []) {
    const range = fromRange(context.state.doc, edit.range);
    if (!range || mapped?.touchesRange(range.from, range.to)) return undefined;
    changes.push({
      from: mapped?.mapPos(range.from, 1) ?? range.from,
      to: mapped?.mapPos(range.to, 1) ?? range.to,
      insert: edit.newText
    });
  }
  return changes;
}

const completionKinds: Readonly<Record<number, string>> = {
  1: 'text',
  2: 'method',
  3: 'function',
  4: 'class',
  5: 'property',
  6: 'variable',
  7: 'class',
  8: 'interface',
  9: 'namespace',
  10: 'property',
  12: 'constant',
  13: 'enum',
  14: 'keyword',
  15: 'snippet',
  16: 'color',
  17: 'text',
  18: 'text',
  20: 'constant',
  21: 'constant',
  22: 'class',
  23: 'event',
  24: 'operator',
  25: 'type'
};
