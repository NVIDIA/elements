// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeFixture, createFixture } from '@internals/testing';
import { ChangeSet, Text } from '@codemirror/state';
import {
  acceptCompletion,
  CompletionContext,
  currentCompletions,
  type CompletionResult,
  type CompletionSource
} from '@codemirror/autocomplete';
import { userEvent } from 'vitest/browser';
import { editorEngines } from '../editor-engine.js';
import type { CodeEditor } from '../../../code-editor/index.js';
import { html } from 'lit';

import { MemoryCodeProvider } from '../../../resources/index.js';
import '../../../code-controller/define.js';
import '../../../code-editor/define.js';
import type { TextSnapshot } from '../../../resources/index.js';
import type { CodeLanguageService } from '../../../code-editor/types.js';

import { fromPosition, toPosition } from '../../lsp/positions.js';

async function editorFixture() {
  const provider = new MemoryCodeProvider([
    { uri: 'file:///main.ts', text: 'const answer = 42;\n' },
    { uri: 'file:///other.ts', text: 'other' }
  ]);
  const fixture = await createFixture(html`
    <nve-code-controller id="project" .provider=${provider}></nve-code-controller>
    <nve-code-editor id="first" commandfor="project" src="file:///main.ts" label="First editor"></nve-code-editor>
    <nve-code-editor id="second" commandfor="project" src="file:///main.ts" label="Second editor"></nve-code-editor>
  `);
  const first = fixture.querySelector('nve-code-editor');
  const second = fixture.querySelectorAll('nve-code-editor')[1];
  if (!first || !second) throw new Error('Missing editor fixture');
  await Promise.all([first.whenReady(), second.whenReady()]);
  return { fixture, first, second, provider };
}

interface CompletionFixtureResult {
  readonly from: number;
  readonly to: number;
  readonly options: readonly { readonly label: string; readonly insert?: string; readonly detail?: string }[];
}

/** Keeps offset-driven interaction fixtures independent of protocol coordinate boilerplate. */
function completionService(
  provider: (context: {
    readonly snapshot: TextSnapshot;
    readonly position: number;
    readonly signal: AbortSignal;
  }) => CompletionFixtureResult | null | Promise<CompletionFixtureResult | null>
): CodeLanguageService {
  return {
    completion: async (params, { snapshot, signal }) => {
      const doc = Text.of(snapshot.text.split('\n'));
      const position = fromPosition(doc, params.position);
      if (position === null) return null;
      const result = await provider({ snapshot, position, signal });
      if (!result) return null;
      const start = toPosition(doc, result.from) ?? { line: -1, character: -1 };
      const end = toPosition(doc, result.to) ?? { line: -1, character: -1 };
      return result.options.map(option => ({
        label: option.label,
        detail: option.detail,
        textEdit: { range: { start, end }, newText: option.insert ?? option.label }
      }));
    }
  };
}

/** Test/application-style document replacement through its captured authority, independent of view permissions. */
function setDocumentText(target: HTMLElement, text: string): void {
  const session = editorEngines.get(target)?.session;
  if (!session?.writer) throw new Error('Missing writable document');
  const snapshot = session.snapshot;
  const result = session.writer.apply({
    id: crypto.randomUUID(),
    origin: 'test-application',
    expectedRevision: snapshot.revision,
    edits: [{ from: 0, to: snapshot.length, insert: text }]
  });
  if (result.kind !== 'applied' && result.kind !== 'unchanged')
    throw new Error(`Document replacement failed: ${result.kind}`);
}

async function completionView(editor: CodeEditor, position: number) {
  editor.completion = true;
  editor.focus();
  await expect.poll(() => editor.completionReady).toBe(true);
  editor.reveal(position);
  const view = editorEngines.get(editor)?.view;
  if (!view) throw new Error('Missing editing view');
  return view;
}

async function openLocalCompletion(editor: CodeEditor, position: number) {
  const view = await completionView(editor, position);
  editor.executeCommand('--trigger-completion');
  await expect.poll(() => currentCompletions(view.state).length > 0).toBe(true);
  return view;
}

async function localCompletionResult(editor: CodeEditor, position: number) {
  const view = await completionView(editor, position);
  const source = view.state.languageDataAt<CompletionSource>('autocomplete', position)[0];
  if (!source) throw new Error('Missing local completion source');
  const result = await source(new CompletionContext(view.state, position, true, view));
  if (!result) throw new Error('Missing local completion result');
  return { view, result };
}

function mapCompletion(result: CompletionResult, changes: ChangeSet): CompletionResult {
  if (result.to === undefined) throw new Error('Missing explicit replacement end');
  const mapped = result.map?.(
    {
      ...result,
      from: changes.mapPos(result.from, 1),
      to: changes.mapPos(result.to, -1)
    },
    changes
  );
  if (!mapped) throw new Error('Missing mapped completion result');
  return mapped;
}

function applyMappedCompletion(view: Awaited<ReturnType<typeof completionView>>, result: CompletionResult) {
  const option = result.options[0];
  if (!option || typeof option.apply !== 'function' || result.to === undefined)
    throw new Error('Missing additional-edit completion application');
  option.apply(view, option, result.from, result.to);
}

describe('optional completion capability', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('loads cold completion on command and refuses a staged action after readonly changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.completion = true;
    editor.setSelections([{ anchor: 8, head: 8 }]);
    editor.registerLanguageService(completionService(() => ({ from: 6, to: 8, options: [{ label: 'answer' }] })));
    expect(editor.executeCommand('--trigger-completion')).toBe(true);
    editor.readOnly = true;
    await expect.poll(() => editor.completionReady).toBe(true);
    const engine = editorEngines.get(editor)!;
    expect(currentCompletions(engine.view.state)).toEqual([]);
    editor.readOnly = false;
    await editor.updateComplete;
    expect(editor.executeCommand('--trigger-completion')).toBe(true);
    await expect.poll(() => currentCompletions(engine.view.state).length > 0).toBe(true);
    editor.completion = false;
    await expect.poll(() => editor.completionReady).toBe(false);
    expect(currentCompletions(engine.view.state)).toEqual([]);
  });

  it('ignores a staged cold completion after its resource view changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.completion = true;
    editor.setSelections([{ anchor: 8, head: 8 }]);
    editor.registerLanguageService(completionService(() => ({ from: 6, to: 8, options: [{ label: 'answer' }] })));
    expect(editor.executeCommand('--trigger-completion')).toBe(true);
    editor.src = '';
    await Promise.resolve();
    expect(editor.isCommandAvailable('--trigger-completion')).toBe(false);
  });

  it('uses the insert range and snippet format from LSP list defaults', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: () => ({
        isIncomplete: true,
        itemDefaults: {
          insertTextFormat: 2,
          editRange: {
            insert: { start: { line: 0, character: 6 }, end: { line: 0, character: 8 } },
            replace: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } }
          }
        },
        items: [{ label: 'result', filterText: 'an', textEditText: 'result(${1:value})$0' }]
      })
    });
    const view = await openLocalCompletion(setup.first, 8);
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('const result(value)swer = 42;\n');
    expect(setup.first.getSelectionContext()?.selections).toEqual([{ anchor: 13, head: 18 }]);
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(setup.first.getSelectionContext()!.snapshot.text);
  });

  it('uses an explicit insert-replace edit before the list replacement default', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: () => ({
        isIncomplete: false,
        itemDefaults: { editRange: { start: { line: 0, character: 0 }, end: { line: 0, character: 12 } } },
        items: [
          {
            label: 'renamed',
            filterText: 'an',
            textEdit: {
              insert: { start: { line: 0, character: 6 }, end: { line: 0, character: 8 } },
              replace: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } },
              newText: 'renamed'
            }
          }
        ]
      })
    });
    const view = await openLocalCompletion(setup.first, 8);
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('const renamedswer = 42;\n');
  });

  it('uses plain insert text with the native word range when no text edit is supplied', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: () => [
        {
          label: 'let declaration',
          filterText: 'const',
          insertText: 'let',
          kind: 14,
          sortText: 'a',
          documentation: { kind: 'markdown', value: 'A block scoped declaration.' }
        }
      ]
    });
    const view = await openLocalCompletion(setup.first, 5);
    expect(currentCompletions(view.state)[0]).toMatchObject({
      displayLabel: 'let declaration',
      type: 'keyword',
      sortText: 'a',
      info: 'A block scoped declaration.'
    });
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('let answer = 42;\n');
  });

  it('inserts the item label at the caret when neither text nor a native word is available', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setDocumentText(setup.first, '');
    setup.first.registerLanguageService({ completion: () => [{ label: 'greeting', documentation: 'A greeting.' }] });
    const view = await openLocalCompletion(setup.first, 0);
    expect(currentCompletions(view.state)[0]?.info).toBe('A greeting.');
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('greeting');
  });

  it('omits candidates that differ from the common valid replacement range', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: () => [
        {
          label: 'matching',
          filterText: 'answer',
          textEdit: {
            range: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } },
            newText: 'matching'
          }
        },
        {
          label: 'different-start',
          textEdit: {
            range: { start: { line: 0, character: 7 }, end: { line: 0, character: 12 } },
            newText: 'different'
          }
        },
        {
          label: 'different-end',
          textEdit: {
            range: { start: { line: 0, character: 6 }, end: { line: 0, character: 11 } },
            newText: 'different'
          }
        },
        {
          label: 'invalid-range',
          textEdit: {
            range: { start: { line: 99, character: 0 }, end: { line: 99, character: 1 } },
            newText: 'invalid'
          }
        }
      ]
    });
    const view = await openLocalCompletion(setup.first, 12);
    expect(currentCompletions(view.state).map(item => item.displayLabel)).toEqual(['matching']);
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('const matching = 42;\n');
  });

  it('maps additional edits through disjoint typing while retaining one shared completion undo event', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setDocumentText(setup.first, '// before\n// marker\nconst answer = 42;\n');
    setup.first.registerLanguageService({
      completion: () => [
        {
          label: 'result',
          textEdit: {
            range: { start: { line: 2, character: 6 }, end: { line: 2, character: 12 } },
            newText: 'result'
          },
          additionalTextEdits: [
            {
              range: { start: { line: 1, character: 3 }, end: { line: 1, character: 9 } },
              newText: 'after'
            }
          ]
        }
      ]
    });
    const { view, result } = await localCompletionResult(setup.first, 32);
    const firstChange = ChangeSet.of({ from: 2, insert: ' first' }, view.state.doc.length);
    view.dispatch({ changes: firstChange });
    const once = mapCompletion(result, firstChange);
    const secondChange = ChangeSet.of({ from: 3, insert: ' second' }, view.state.doc.length);
    view.dispatch({ changes: secondChange });
    const mapped = mapCompletion(once, secondChange);
    const beforeCompletion = setup.first.getSelectionContext()!.snapshot.text;
    applyMappedCompletion(view, mapped);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe(
      beforeCompletion.replace('marker', 'after').replace('answer', 'result')
    );
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(setup.first.getSelectionContext()!.snapshot.text);
    setup.first.executeCommand('--undo');
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe(beforeCompletion);
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(beforeCompletion);
  });

  it('applies neither the primary edit nor additional edits when typing invalidates an additional range', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setDocumentText(setup.first, '// marker\nconst answer = 42;\n');
    setup.first.registerLanguageService({
      completion: () => [
        {
          label: 'result',
          textEdit: {
            range: { start: { line: 1, character: 6 }, end: { line: 1, character: 12 } },
            newText: 'result'
          },
          additionalTextEdits: [
            {
              range: { start: { line: 0, character: 3 }, end: { line: 0, character: 9 } },
              newText: 'after'
            }
          ]
        }
      ]
    });
    const { view, result } = await localCompletionResult(setup.first, 22);
    const changes = ChangeSet.of({ from: 3, to: 9, insert: 'changed' }, view.state.doc.length);
    view.dispatch({ changes });
    const mapped = mapCompletion(result, changes);
    const beforeCompletion = setup.first.getSelectionContext()!.snapshot.text;
    applyMappedCompletion(view, mapped);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe(beforeCompletion);
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(beforeCompletion);
  });

  it('keeps a snippet and its additional edit in one accepted document transaction', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: () => [
        {
          label: 'call',
          insertTextFormat: 2,
          textEdit: {
            range: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } },
            newText: 'call(${1:value})$0'
          },
          additionalTextEdits: [
            {
              range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
              newText: '// import\n'
            }
          ]
        }
      ]
    });
    const { view, result } = await localCompletionResult(setup.first, 12);
    const original = setup.first.getSelectionContext()!.snapshot.text;
    applyMappedCompletion(view, result);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('// import\nconst call(value) = 42;\n');
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(setup.first.getSelectionContext()!.snapshot.text);
    setup.first.executeCommand('--undo');
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe(original);
    expect(setup.second.getSelectionContext()!.snapshot.text).toBe(original);
  });

  it('leaves text and completion presentation unchanged when a local service has no candidates', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const service = vi.fn(() => []);
    setup.first.registerLanguageService({ completion: service });
    const view = await completionView(setup.first, 0);
    setup.first.executeCommand('--trigger-completion');
    await expect.poll(() => service.mock.calls.length).toBe(1);
    expect(currentCompletions(view.state)).toEqual([]);
    expect(setup.first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('const answer = 42;\n');
  });

  it('accepts local standard language requests and applies completion edits as one shared history event', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.getSelectionContext()!.snapshot.text;
    first.registerLanguageService({
      completion: (params, { snapshot }) => {
        expect(params.textDocument.uri).toBe(snapshot.uri);
        expect(snapshot.revision).toBe(first.session?.snapshot.revision);
        return {
          isIncomplete: false,
          itemDefaults: { editRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } } },
          items: [
            {
              label: 'result',
              filterText: 'answer',
              detail: 'A local analyzer result',
              insertText: 'result',
              kind: 6,
              additionalTextEdits: [
                {
                  range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
                  newText: '// inserted\n'
                }
              ]
            }
          ]
        };
      },
      documentSymbols: () => [
        {
          name: 'answer',
          kind: 14,
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 18 } },
          selectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 12 } }
        }
      ]
    });
    expect(await first.getOutline(new AbortController().signal)).toMatchObject([{ label: 'answer' }]);
    first.completion = true;
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    first.reveal(12);
    first.executeCommand('--trigger-completion');
    const view = editorEngines.get(first)?.view;
    if (!view) throw new Error('Missing editing view');
    await expect.poll(() => currentCompletions(view.state).map(item => item.displayLabel)).toContain('result');
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(first.getSelectionContext()!.snapshot.text).toBe('// inserted\nconst result = 42;\n');
    expect(second.getSelectionContext()!.snapshot.text).toBe(first.getSelectionContext()!.snapshot.text);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.getSelectionContext()!.snapshot.text).toBe(original);
    expect(second.getSelectionContext()!.snapshot.text).toBe(original);
  });

  it('inserts an LSP snippet while keeping its editable placeholder local to the invoking view', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: ({ position }) => [
        {
          label: 'call',
          insertTextFormat: 2,
          textEdit: { range: { start: position, end: position }, newText: 'call(${1:value})$0' }
        }
      ]
    });
    setup.first.completion = true;
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.reveal(0);
    setup.first.executeCommand('--trigger-completion');
    const view = editorEngines.get(setup.first)?.view;
    if (!view) throw new Error('Missing editing view');
    await expect.poll(() => currentCompletions(view.state).length).toBe(1);
    await expect.poll(() => acceptCompletion(view)).toBe(true);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('call(value)const answer = 42;\n');
    expect(setup.first.getSelectionContext()?.selections).toEqual([{ anchor: 5, head: 10 }]);
    expect(setup.second.getSelectionContext()?.selections).not.toEqual([{ anchor: 5, head: 10 }]);
  });

  it('omits completion items whose additional edits cannot form one atomic batch', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.registerLanguageService({
      completion: ({ position }) => {
        const range = { start: position, end: position };
        return [
          {
            label: 'invalid-range',
            textEdit: { range, newText: 'invalid' },
            additionalTextEdits: [
              {
                range: { start: { line: 99, character: 0 }, end: { line: 99, character: 0 } },
                newText: 'invalid'
              }
            ]
          },
          {
            label: 'overlapping-edits',
            textEdit: { range, newText: 'overlapping' },
            additionalTextEdits: [{ range, newText: 'overlapping' }]
          },
          { label: 'valid', textEdit: { range, newText: 'valid' } }
        ];
      }
    });
    setup.first.completion = true;
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.reveal(0);
    setup.first.executeCommand('--trigger-completion');
    const view = editorEngines.get(setup.first)?.view;
    if (!view) throw new Error('Missing editing view');
    await expect.poll(() => currentCompletions(view.state).map(item => item.label)).toEqual(['valid']);
    expect(setup.first.getSelectionContext()!.snapshot.text).toBe('const answer = 42;\n');
  });

  it('preserves completion local language-service', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const firstSource = vi.fn((position: number) => ({
      from: position,
      to: position,
      options: [{ label: 'firstSuggestion' }]
    }));
    const secondSource = vi.fn((position: number) => ({
      from: position,
      to: position,
      options: [{ label: 'secondSuggestion' }]
    }));
    {
      first.registerLanguageService(completionService(context => firstSource(context.position)));
      second.registerLanguageService(completionService(context => secondSource(context.position)));
    }
    first.completion = true;
    second.completion = true;
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    second.focus();
    await expect.poll(() => second.completionReady).toBe(true);
    const original = second.session!.snapshot.text;
    const view = editorEngines.get(second)?.view;
    if (!view) throw new Error('Missing second editor view');
    view.focus();
    await userEvent.keyboard('!');
    await expect
      .poll(() => second.shadowRoot?.querySelector('.cm-tooltip-autocomplete')?.textContent)
      .toContain('secondSuggestion');
    expect(secondSource).toHaveBeenCalled();
    expect(firstSource).not.toHaveBeenCalled();
    expect(first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    expect(first.session?.snapshot.text).toBe(`!${original}`);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(second.session?.snapshot.text).toBe(original);
    expect(second.isCommandAvailable('--undo')).toBe(false);
  });

  it('requires explicit activation, loads its module, and accepts engine-neutral candidates', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const provider = vi.fn(() => ({ from: 0, to: 0, options: [{ label: 'suggestion' }] }));
    setup.first.registerLanguageService(completionService(provider));
    expect(setup.first.completionReady).toBe(false);
    expect(setup.first.executeCommand('--trigger-completion')).toBe(false);
    setup.first.completion = true;
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.reveal(0);
    setup.first.executeCommand('--trigger-completion');
    await expect
      .poll(() => setup.first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')?.textContent)
      .toContain('suggestion');
    expect(provider).toHaveBeenCalled();
    setup.first.completion = false;
    await setup.first.updateComplete;
    expect(setup.first.completionReady).toBe(false);
    expect(setup.first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
  });

  it('cancels and ignores asynchronous candidates after document edits', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    let resolve: ((value: CompletionFixtureResult) => void) | undefined;
    let signal: AbortSignal | undefined;
    setup.first.registerLanguageService(
      completionService(context => {
        signal = context.signal;
        return new Promise<CompletionFixtureResult>(done => {
          resolve = done;
        });
      })
    );
    setup.first.completion = true;
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.reveal(0);
    setup.first.executeCommand('--trigger-completion');
    await expect.poll(() => !!resolve).toBe(true);
    setup.second.applyEdits({
      expectedRevision: setup.second.session!.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: '//' }]
    });
    resolve?.({ from: 0, to: 0, options: [{ label: 'stale-result' }] });
    await expect.poll(() => signal?.aborted).toBe(true);
    expect(setup.first.shadowRoot?.textContent).not.toContain('stale-result');
  });

  it('rejects invalid ranges and reports producer failures without breaking editing', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const invalid = vi.fn(() => ({ from: -1, to: 0, options: [{ label: 'invalid' }] }));
    const registration = setup.first.registerLanguageService(completionService(invalid));
    setup.first.completion = true;
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.reveal(0);
    setup.first.executeCommand('--trigger-completion');
    await expect.poll(() => invalid.mock.calls.length).toBe(1);
    expect(setup.first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    const errors = vi.fn();
    setup.first.addEventListener('code-error', errors);
    registration.update(
      completionService(() => {
        throw new Error('Completion unavailable');
      })
    );
    setup.first.focus();
    await expect.poll(() => setup.first.completionReady).toBe(true);
    setup.first.executeCommand('--trigger-completion');
    await expect.poll(() => errors.mock.calls.length).toBe(1);
    expect(
      setup.first.applyEdits({
        expectedRevision: setup.first.session!.snapshot.revision,
        edits: [{ from: 0, to: 0, insert: '//' }]
      }).kind
    ).toBe('applied');
  });
});
