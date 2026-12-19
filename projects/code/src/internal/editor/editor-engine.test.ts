// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { currentCompletions } from '@codemirror/autocomplete';
import { LRLanguage, language as languageFacet } from '@codemirror/language';
import { forEachDiagnostic } from '@codemirror/lint';
import { getSearchQuery } from '@codemirror/search';
import { Compartment, StateEffect, Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { parser as javascript } from '@lezer/javascript';
import { parser as json } from '@lezer/json';
import { MemoryCodeProvider } from '../../resources/index.js';
import { registerLanguageResources } from '../languages/registry.js';
import { fromPosition, toPosition } from '../lsp/positions.js';
import { TextSession } from '../resources/text-session.js';
import { editorEngines } from './editor-engine.js';
import type { Extension } from '@codemirror/state';
import type { CodeLanguageService } from '../../code-editor/types.js';
import type { CodeInput } from '../../code-input/code-input.js';
import type { CodeTextSession, TextSessionUpdate, TextSnapshot } from '../../resources/index.js';
import '../../code-controller/define.js';
import '../../code-editor/define.js';
import '../../code-input/define.js';
import '../../languages/javascript.js';
import '../../languages/typescript.js';

describe('editor engine contributions', () => {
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

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('configures language, wrapping, line numbers, and rejects invalid public selections', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.language = 'typescript';
    editor.lineNumbers = true;
    editor.lineWrap = true;
    await editor.updateComplete;
    await expect.poll(() => editor.shadowRoot?.querySelector('.nve-code-keyword')?.textContent).toBe('const');
    expect(editor.shadowRoot?.querySelector('.cm-lineNumbers')).not.toBeNull();
    expect(editor.shadowRoot?.querySelector('.cm-lineWrapping')).not.toBeNull();
    expect(() => editor.setSelections([])).toThrow(RangeError);
    expect(() => editor.setSelections([{ anchor: 0, head: 1 }], 2)).toThrow(RangeError);
    expect(editor.executeCommand('--select-all')).toBe(true);
    expect(editor.getSelectionContext()?.selections).toEqual([
      { anchor: 0, head: editor.session?.snapshot.text.length }
    ]);
  });

  it('drops an accepted Find request when src changes before its configuration continuation', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.search = true;
    await elementIsStable(editor);
    await expect.poll(() => editor.searchReady).toBe(true);
    const engine = editorEngines.get(editor)!;
    const requested = vi.fn();
    editor.addEventListener('find-request', requested);
    editor.setSelections([{ anchor: 0, head: 5 }]);
    const query = engine.searchQuery;
    const focused = document.activeElement;

    const pending = engine.executeSearch('--find');
    editor.src = 'file:///other.ts';
    expect(editorEngines.get(editor)).toBe(engine);
    expect(engine.current).toBe(false);
    await pending;
    expect(requested).not.toHaveBeenCalled();
    expect(engine.searchQuery).toEqual(query);
    expect(document.activeElement).toBe(focused);
    await editor.whenReady();
    expect(editor.snapshot?.text).toBe('other');
    expect(editor.searchQuery?.search ?? '').toBe('');
  });

  it('executes a pending Find request on reconstructed presentation within the same attachment', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.search = true;
    await elementIsStable(editor);
    await expect.poll(() => editor.searchReady).toBe(true);
    const engine = editorEngines.get(editor)!;
    const original = engine.view;
    const requested = vi.fn();
    editor.addEventListener('find-request', requested);
    editor.setSelections([{ anchor: 6, head: 12 }]);

    const pending = engine.executeSearch('--find');
    engine.reconstruct();
    expect(engine.view).not.toBe(original);
    await pending;
    expect(requested).toHaveBeenCalledOnce();
    expect(requested.mock.calls[0]![0].target).toBe(editor);
    expect(editor.searchQuery?.search).toBe('answer');
    expect(engine.current).toBe(true);
  });

  it('installs the current Find request owner when retained search state returns to a resource', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const editor = setup.first;
    editor.search = true;
    await elementIsStable(editor);
    await expect.poll(() => editor.searchReady).toBe(true);
    const original = editorEngines.get(editor)!;
    const session = editor.session;
    editor.setSearchQuery({ search: 'answer' });
    editor.src = 'file:///other.ts';
    await editor.whenReady();
    editor.src = 'file:///main.ts';
    await editor.whenReady();
    await expect.poll(() => editor.searchReady).toBe(true);
    const current = editorEngines.get(editor)!;
    const requested = vi.fn();
    editor.addEventListener('find-request', requested);

    expect(current).not.toBe(original);
    expect(editor.session).toBe(session);
    expect(editor.searchQuery?.search).toBe('answer');
    await current.executeSearch('--find');
    expect(requested).toHaveBeenCalledOnce();
    expect(requested.mock.calls[0]![0].target).toBe(editor);
  });

  it('handles provider resets, missing revision continuity, and session closure without retaining stale views', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    let snapshot: TextSnapshot = { uri: 'app:///reset', revision: 'v1', length: 6, text: 'a\r\nb\r\n' };
    const listeners = new Set<(update: TextSessionUpdate) => void>();
    const session: CodeTextSession = {
      get snapshot() {
        return snapshot;
      },
      subscribe(listener) {
        listeners.add(listener);
        listener({ kind: 'reset', snapshot });
        return () => {
          listeners.delete(listener);
        };
      }
    };
    const release = vi.fn();
    const controller = globalThis.document.createElement('nve-code-controller');
    controller.provider = {
      resolveUri: (uri: string) => uri,
      openText: async () => ({ session, release })
    };
    fixture.append(controller);
    setup.first.commandForElement = controller;
    setup.first.src = snapshot.uri;
    await setup.first.whenReady();
    setup.first.reveal(3, 4);
    snapshot = { ...snapshot, revision: 'v2', length: 18, text: 'let reset = true;\n' };
    for (const listener of [...listeners]) listener({ kind: 'reset', snapshot });
    expect(setup.first.shadowRoot?.querySelector('.cm-content')?.textContent).toBe('let reset = true;');
    const error = vi.fn();
    setup.first.addEventListener('code-error', error);
    snapshot = { ...snapshot, revision: 'v3', length: 9, text: 'recovered' };
    for (const listener of [...listeners])
      listener({ kind: 'change', change: { id: 'gap', origin: 'remote', before: 'missing', after: 'v3', edits: [] } });
    expect(error).toHaveBeenCalledOnce();
    expect(setup.first.shadowRoot?.querySelector('.cm-content')?.textContent).toBe('recovered');
    for (const listener of [...listeners]) listener({ kind: 'closed' });
    expect(setup.first.session).toBeUndefined();
    expect(setup.first.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('editor source reveal', () => {
  function viewFor(editor: CodeInput): EditorView {
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing active editor engine');
    return engine.view;
  }

  function visible(view: EditorView, position: number): boolean {
    const point = view.coordsAtPos(position);
    const viewport = view.scrollDOM.getBoundingClientRect();
    return (
      !!point &&
      point.left >= viewport.left - 1 &&
      point.right <= viewport.left + view.scrollDOM.clientWidth + 1 &&
      point.top >= viewport.top - 1 &&
      point.bottom <= viewport.top + view.scrollDOM.clientHeight + 1
    );
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  async function setup(source: string) {
    fixture = await createFixture(html`
      <button type="button">Preview control</button>
      <nve-code-input label="Source" .value=${source}
        style="width: 320px; --height: 160px; --min-height: 0; --font-size: 14px; --font-family: monospace;">
      </nve-code-input>
    `);
    const editor = fixture.querySelector('nve-code-input');
    const button = fixture.querySelector('button');
    if (!editor || !button) throw new Error('Missing reveal fixture');
    await editor.whenReady();
    await elementIsStable(editor);
    const view = viewFor(editor);
    await expect.poll(() => view.scrollDOM.clientHeight).toBeGreaterThan(0);
    return { editor, view, button };
  }

  it('selects and focuses by default while revealing an entire offscreen opening tag on both axes', async () => {
    const source = `${'// preceding\n'.repeat(40)}${' '.repeat(100)}<strong>target</strong>${' '.repeat(80)}\n${'// following\n'.repeat(40)}`;
    const { editor, view } = await setup(source);
    const from = source.indexOf('<strong>');
    const to = from + '<strong>target</strong>'.length;
    expect(view.scrollDOM.scrollLeft).toBe(0);
    editor.reveal(from, to);
    await expect.poll(() => visible(view, from) && visible(view, to)).toBe(true);
    expect(view.scrollDOM.scrollLeft).toBeGreaterThan(0);
    expect(view.scrollDOM.scrollTop).toBeGreaterThan(0);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: from, head: to }]);
    expect(view.hasFocus).toBe(true);
  });

  it('centers a range while preserving the current selection and preview focus', async () => {
    const source = `${'// preceding\n'.repeat(40)}${' '.repeat(100)}target${' '.repeat(100)}\n${'// following\n'.repeat(40)}`;
    const { editor, view, button } = await setup(source);
    editor.setSelections([{ anchor: 0, head: 4 }]);
    button.focus();
    const from = source.indexOf('target');
    const to = from + 'target'.length;
    editor.reveal(from, to, { select: false, focus: false, x: 'center', y: 'center' });
    await expect
      .poll(() => {
        const start = view.coordsAtPos(from);
        const end = view.coordsAtPos(to);
        const viewport = view.scrollDOM.getBoundingClientRect();
        return (
          !!start &&
          !!end &&
          Math.abs((start.left + end.right) / 2 - viewport.left - view.scrollDOM.clientWidth / 2) < 3 &&
          Math.abs((start.top + end.bottom) / 2 - viewport.top - view.scrollDOM.clientHeight / 2) < 3
        );
      })
      .toBe(true);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 4 }]);
    expect(document.activeElement).toBe(button);
  });

  it('places a target at requested margins without changing preview focus', async () => {
    const source = `${'// preceding\n'.repeat(40)}${' '.repeat(100)}target${' '.repeat(100)}\n${'// following\n'.repeat(40)}`;
    const { editor, view, button } = await setup(source);
    button.focus();
    const from = source.indexOf('target');
    editor.reveal(from, from + 6, { focus: false, x: 'start', y: 'start', xMargin: 24, yMargin: 18 });
    await expect
      .poll(() => {
        const start = view.coordsAtPos(from);
        const viewport = view.scrollDOM.getBoundingClientRect();
        return !!start && Math.abs(start.left - viewport.left - 24) < 2 && Math.abs(start.top - viewport.top - 18) < 2;
      })
      .toBe(true);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: from, head: from + 6 }]);
    expect(document.activeElement).toBe(button);
  });

  it('can focus a revealed range without changing selection', async () => {
    const { editor, view, button } = await setup('first\nsecond\n');
    editor.setSelections([{ anchor: 0, head: 5 }]);
    button.focus();
    editor.reveal(6, 12, { select: false });
    await expect.poll(() => view.hasFocus).toBe(true);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 5 }]);
  });

  it('prioritizes the requested beginning when a range exceeds the viewport', async () => {
    const source = Array.from({ length: 80 }, (_, index) => `${index} ${'x'.repeat(160)}`).join('\n');
    const { editor, view } = await setup(source);
    editor.reveal(source.length, source.length, { focus: false });
    await expect.poll(() => visible(view, source.length)).toBe(true);
    expect(visible(view, 0)).toBe(false);
    editor.reveal(0, source.length, { focus: false });
    await expect.poll(() => visible(view, 0)).toBe(true);
    expect(visible(view, source.length)).toBe(false);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: source.length }]);
  });

  it('keeps a deeply indented tag name visible when its selected opening tag exceeds the viewport', async () => {
    const opening = `<nve-button title="${'long attribute '.repeat(30)}">`;
    const source = `${'// preceding\n'.repeat(20)}${' '.repeat(100)}${opening}Action</nve-button>\n`;
    const { editor, view } = await setup(source);
    const from = source.indexOf('<nve-button');
    const to = from + opening.length;
    editor.reveal(from, to);
    await expect.poll(() => visible(view, from) && visible(view, from + '<nve-button'.length)).toBe(true);
    expect(view.scrollDOM.scrollLeft).toBeGreaterThan(0);
    expect(visible(view, to)).toBe(false);
    expect(editor.getSelectionContext()?.selections).toEqual([{ anchor: from, head: to }]);
    expect(view.hasFocus).toBe(true);
  });
});

describe('editor keyboard configuration and lazy completion', () => {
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

  function engineFor(host: HTMLElement) {
    const engine = editorEngines.get(host);
    if (!engine) throw new Error('Missing editing engine');
    return engine;
  }

  function pairingHandlers(host: HTMLElement) {
    // This plain-text fixture has no input handler other than native bracket pairing.
    return engineFor(host).view.state.facet(EditorView.inputHandler);
  }

  function elsewhere(fixture: HTMLElement): void {
    const button = document.createElement('button');
    button.textContent = 'Elsewhere';
    fixture.append(button);
    button.focus();
  }

  let fixture: HTMLElement | undefined;
  let dispose: (() => void) | undefined;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
    dispose?.();
    dispose = undefined;
  });

  it('installs default pairing before readiness without enabling completion', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    setDocumentText(first, '');
    expect(first.ready).toBe(true);
    expect(pairingHandlers(first).length).toBeGreaterThan(0);
    expect(first.completionReady).toBe(false);

    first.focus();
    await userEvent.keyboard('(');
    expect(first.snapshot?.text).toBe('()');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(first.completionReady).toBe(false);
    expect(first.executeCommand('--trigger-completion')).toBe(false);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.snapshot?.text).toBe('');
  });

  it('does not treat prior pairing focus as permission to load newly enabled completion while blurred', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const completion = vi.fn(() => []);
    first.registerLanguageService({ completion });
    first.focus();
    await expect.poll(() => pairingHandlers(first).length).toBeGreaterThan(0);
    elsewhere(fixture);

    first.completion = true;
    await elementIsStable(first);
    expect(first.completionReady).toBe(false);
    expect(pairingHandlers(first).length).toBeGreaterThan(0);
    expect(completion).not.toHaveBeenCalled();

    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    expect(completion).not.toHaveBeenCalled();
  });

  it('installs requested completion without installing disabled bracket pairing', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.closeBrackets = false;
    first.completion = true;
    first.registerLanguageService(completionService(() => ({ from: 6, to: 8, options: [{ label: 'answer' }] })));
    await elementIsStable(first);
    expect(pairingHandlers(first)).toHaveLength(0);
    expect(first.completionReady).toBe(false);
    first.setSelections([{ anchor: 8, head: 8 }]);

    expect(first.executeCommand('--trigger-completion')).toBe(true);
    await expect.poll(() => currentCompletions(engineFor(first).view.state).length).toBeGreaterThan(0);
    expect(first.completionReady).toBe(true);
    expect(pairingHandlers(first)).toHaveLength(0);
  });

  it('keeps canceled completion cold until source focus after reenabling while blurred', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.completion = true;
    first.focus();
    first.completion = false;
    await import('./extensions/completion.extension.js');
    await elementIsStable(first);
    expect(first.completionReady).toBe(false);

    elsewhere(fixture);
    first.completion = true;
    await elementIsStable(first);
    expect(first.completionReady).toBe(false);
    expect(pairingHandlers(first).length).toBeGreaterThan(0);
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
  });

  it('restores warmed pairing while blurred without changing text, selection, or history', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.focus();
    await expect.poll(() => pairingHandlers(first).length).toBeGreaterThan(0);
    elsewhere(fixture);
    const snapshot = first.snapshot;
    const selections = first.getSelectionContext()?.selections;
    const undo = first.isCommandAvailable('--undo');

    first.closeBrackets = false;
    await elementIsStable(first);
    expect(pairingHandlers(first)).toHaveLength(0);
    first.closeBrackets = true;
    await elementIsStable(first);
    await expect.poll(() => pairingHandlers(first).length).toBeGreaterThan(0);

    expect(engineFor(first).view.hasFocus).toBe(false);
    expect(first.snapshot).toBe(snapshot);
    expect(first.getSelectionContext()?.selections).toEqual(selections);
    expect(first.isCommandAvailable('--undo')).toBe(undo);
    expect(first.completionReady).toBe(false);
  });

  it('keeps explicit completion demand through pending Lit and service updates using the latest service', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const original = vi.fn(() => ({ from: 6, to: 8, options: [{ label: 'answer-original' }] }));
    const updated = vi.fn(() => ({ from: 6, to: 8, options: [{ label: 'answer-updated' }] }));
    const registration = first.registerLanguageService(completionService(original));
    first.closeBrackets = false;
    first.setSelections([{ anchor: 8, head: 8 }]);
    first.completion = true;
    expect(engineFor(first).view.hasFocus).toBe(false);

    // Invoke before Lit processes the new property, then replace the service
    // while that explicit request still awaits its optional adapter.
    expect(first.executeCommand('--trigger-completion')).toBe(true);
    registration.update(completionService(updated));
    await elementIsStable(first);
    await expect
      .poll(() => currentCompletions(engineFor(first).view.state).map(option => option.label))
      .toEqual(['answer-updated']);

    expect(original).not.toHaveBeenCalled();
    expect(updated).toHaveBeenCalled();
    expect(first.completionReady).toBe(true);
    expect(pairingHandlers(first)).toHaveLength(0);
  });

  it('allows synchronous error recovery to retry completion without retaining a failed installation task', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const valid = completionService(({ position }) => ({
      from: 6,
      to: position,
      options: [{ label: 'answer-recovered' }]
    }));
    let fail = false;
    first.registerLanguageService({
      get completion() {
        if (fail) {
          fail = false;
          throw new Error('Transient completion configuration failure');
        }
        return valid.completion!;
      }
    });
    first.completion = true;
    first.setSelections([{ anchor: 8, head: 8 }]);
    const before = first.snapshot!.text;
    const recover = vi.fn(() => {
      expect(first.executeCommand('--trigger-completion')).toBe(true);
    });
    first.addEventListener('code-error', recover);
    fail = true;

    first.focus();
    await expect
      .poll(() => currentCompletions(engineFor(first).view.state).map(option => option.label))
      .toEqual(['answer-recovered']);
    expect(recover).toHaveBeenCalledOnce();
    await userEvent.keyboard('x');
    expect(first.snapshot?.text).toBe(before.slice(0, 8) + 'x' + before.slice(8));
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.snapshot?.text).toBe(before);
    expect(recover).toHaveBeenCalledOnce();
  });

  it('preserves native pair tracking through repeated focus and completion commands', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.completion = true;
    setDocumentText(first, '');
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    await expect.poll(() => pairingHandlers(first).length).toBeGreaterThan(0);
    await userEvent.keyboard('(');
    expect(first.snapshot?.text).toBe('()');

    first.focus();
    expect(first.executeCommand('--trigger-completion')).toBe(true);
    expect(first.executeCommand('--trigger-completion')).toBe(true);
    await elementIsStable(first);
    await userEvent.keyboard(')');
    expect(first.snapshot?.text).toBe('()');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 2, head: 2 }]);
  });

  it('keeps previously requested pairing after an authoritative reset and presentation reconstruction', async () => {
    const uri = 'app:///reset-pairing';
    let backing = new TextSession({ uri, text: '' });
    const listeners = new Set<(update: TextSessionUpdate) => void>();
    const forward = (update: TextSessionUpdate) => {
      for (const listener of [...listeners]) listener(update);
    };
    let stop = backing.subscribe(forward);
    dispose = () => {
      stop();
      backing.close();
    };
    const session: CodeTextSession = {
      get snapshot() {
        return backing.snapshot;
      },
      get writer() {
        return backing.writer;
      },
      get history() {
        return backing.history;
      },
      subscribe(listener) {
        listeners.add(listener);
        listener({ kind: 'reset', snapshot: backing.snapshot });
        return () => {
          listeners.delete(listener);
        };
      }
    };
    const provider = { resolveUri: (value: string) => value, openText: async () => ({ session, release() {} }) };
    fixture = await createFixture(html`<nve-code-controller .provider=${provider}>
      <nve-code-editor src=${uri} label="Reset source"></nve-code-editor>
    </nve-code-controller>`);
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    editor.focus();
    await expect.poll(() => pairingHandlers(editor).length).toBeGreaterThan(0);

    stop();
    backing.close();
    backing = new TextSession({ uri, text: 'reset ' });
    stop = backing.subscribe(forward);
    await expect.poll(() => pairingHandlers(editor).length).toBeGreaterThan(0);
    editor.reveal(editor.snapshot!.length);
    await userEvent.keyboard('(');
    expect(editor.snapshot?.text).toBe('reset ()');

    engineFor(editor).reconstruct();
    await expect.poll(() => pairingHandlers(editor).length).toBeGreaterThan(0);
    editor.reveal(editor.snapshot!.length);
    await userEvent.keyboard('(');
    expect(editor.snapshot?.text).toBe('reset ()()');
  });
});

describe('production parser loading in editor views', () => {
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

  async function installEditorExtensions(
    host: HTMLElement & { whenReady(): Promise<void> },
    extension: Extension
  ): Promise<() => void> {
    await host.whenReady();
    const engine = editorEngines.get(host);
    if (!engine) throw new Error('Missing native test view');
    const compartment = new Compartment();
    engine.view.dispatch({ effects: StateEffect.appendConfig.of(compartment.of(extension)) });
    return () => {
      if (editorEngines.get(host) === engine) engine.view.dispatch({ effects: compartment.reconfigure([]) });
    };
  }

  function deferred<T>() {
    let settle: (value: T) => void = () => {
      throw new Error('Missing resolver');
    };
    const promise = new Promise<T>(resolve => {
      settle = resolve;
    });
    return { promise, resolve: (value: T) => settle(value) };
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('adapts the selected parser and follows resource switches', async () => {
    const loader = vi.fn(() => json);
    registerLanguageResources({ id: 'integration-selected-parser', loadParser: loader });
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.language = 'integration-selected-parser';
    await expect
      .poll(() => editorEngines.get(setup.first)?.view.state.facet(languageFacet)?.name)
      .toBe('integration-selected-parser');
    setup.first.src = 'file:///other.ts';
    await setup.first.whenReady();
    await expect
      .poll(() => editorEngines.get(setup.first)?.view.state.facet(languageFacet)?.name)
      .toBe('integration-selected-parser');
    expect(loader).toHaveBeenCalledOnce();
    setup.first.language = 'text';
    await setup.first.updateComplete;
    expect(editorEngines.get(setup.first)?.view.state.facet(languageFacet)).toBeNull();
  });

  it('shares a production parser load and preserves text, selection, and history when it becomes available', async () => {
    const syntax = deferred<typeof json>();
    const loader = vi.fn(() => syntax.promise);
    registerLanguageResources({ id: 'integration-lazy-json', loadParser: loader });
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.language = second.language = 'integration-lazy-json';
    await Promise.all([elementIsStable(first), elementIsStable(second)]);
    await expect.poll(() => loader.mock.calls.length).toBe(1);
    const initial = first.session!.snapshot;
    first.applyEdits({ expectedRevision: initial.revision, edits: [{ from: 0, to: 0, insert: '// ' }] });
    first.setSelections([{ anchor: 4, head: 8 }]);
    const edited = first.session!.snapshot;
    const selections = first.getSelectionContext()?.selections;
    syntax.resolve(json);
    await expect
      .poll(() => editorEngines.get(first)?.view.state.facet(languageFacet)?.name)
      .toBe('integration-lazy-json');
    await expect
      .poll(() => editorEngines.get(second)?.view.state.facet(languageFacet)?.name)
      .toBe('integration-lazy-json');
    expect(first.session!.snapshot).toEqual(edited);
    expect(first.getSelectionContext()?.selections).toEqual(selections);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(initial.text);
  });

  it('uses an explicitly installed native extension ahead of syntax loaded later', async () => {
    const syntax = deferred<typeof json>();
    registerLanguageResources({ id: 'integration-native-override', loadParser: () => syntax.promise });
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.language = 'integration-native-override';
    await elementIsStable(setup.first);
    const native = LRLanguage.define({ parser: json, name: 'application-json' });
    await installEditorExtensions(setup.first, native);
    syntax.resolve(json);
    await expect
      .poll(() => editorEngines.get(setup.first)?.view.state.facet(languageFacet)?.name)
      .toBe('application-json');
  });

  it('leaves editing usable after a failed language load without retrying on edits', async () => {
    const error = new Error('offline');
    const loader = vi.fn(() => Promise.reject(error));
    registerLanguageResources({ id: 'integration-failed-json', loadParser: loader });
    const setup = await editorFixture();
    fixture = setup.fixture;
    const reported = vi.fn();
    setup.first.addEventListener('code-error', reported);
    setup.first.language = 'integration-failed-json';
    await elementIsStable(setup.first);
    await expect.poll(() => reported.mock.calls.length).toBe(1);
    const before = setup.first.session!.snapshot;
    setup.first.applyEdits({ expectedRevision: before.revision, edits: [{ from: 0, to: 0, insert: 'x' }] });
    setup.first.requestUpdate();
    await elementIsStable(setup.first);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(setup.first.session!.snapshot.text).toBe('x' + before.text);
    expect(setup.first.executeCommand('--undo')).toBe(true);
  });
});

describe('optional editor interaction integration', () => {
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

  function viewFor(editor: HTMLElement) {
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing active editor engine');
    return engine.view;
  }

  function tooltipOpen(editor: HTMLElement): boolean {
    return editor.shadowRoot?.querySelector('[data-code-tooltips]')?.matches(':popover-open') ?? false;
  }

  function diagnosticRanges(editor: HTMLElement) {
    const ranges: { from: number; to: number; message: string }[] = [];
    forEachDiagnostic(viewFor(editor).state, (diagnostic, from, to) =>
      ranges.push({ from, to, message: diagnostic.message })
    );
    return ranges;
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('loads completion from an external button command and focuses the source editor for Escape dismissal', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.registerLanguageService(
      completionService(() => ({ from: 0, to: 0, options: [{ label: 'toolbarSuggestion' }] }))
    );
    const button = document.createElement('button');
    button.textContent = 'Complete';
    const invoke = vi.fn(() => first.executeCommand('--trigger-completion'));
    button.addEventListener('click', invoke);
    fixture.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);
    first.completion = true;
    expect(first.completionReady).toBe(false);
    button.click();
    expect(invoke).toHaveReturnedWith(true);
    await expect
      .poll(() => first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')?.textContent)
      .toContain('toolbarSuggestion');
    const view = viewFor(first);
    expect(first.completionReady).toBe(true);
    expect(view.hasFocus).toBe(true);
    expect(tooltipOpen(first)).toBe(true);
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    expect(tooltipOpen(first)).toBe(false);
    expect(view.hasFocus).toBe(true);
  });

  it('cancels a pending completion command when disabled in the same turn', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const source = vi.fn(() => ({ from: 0, to: 0, options: [{ label: 'cancelledSuggestion' }] }));
    first.registerLanguageService(completionService(source));
    first.completion = true;
    expect(first.executeCommand('--trigger-completion')).toBe(true);
    first.completion = false;
    await elementIsStable(first);
    expect(first.completionReady).toBe(false);
    expect(first.executeCommand('--trigger-completion')).toBe(false);
    expect(first.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    expect(tooltipOpen(first)).toBe(false);
    expect(source).not.toHaveBeenCalled();
  });

  it('accepts find while its lazy module loads and publishes readiness changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const capability = vi.fn(() => first.searchReady);
    const commands = vi.fn();
    first.addEventListener('capability-change', capability);
    first.addEventListener('command-availability-change', commands);
    expect(first.searchReady).toBe(false);
    expect(first.executeCommand('--find')).toBe(false);
    first.setAttribute('search', '');
    expect(first.searchReady).toBe(false);
    expect(first.isCommandAvailable('--find')).toBe(true);
    expect(first.executeCommand('--find')).toBe(true);
    await expect.poll(() => first.shadowRoot?.querySelector('.nve-code-search-marker')).not.toBeNull();
    expect(first.searchReady).toBe(true);
    expect(capability.mock.results.some(result => result.value === true)).toBe(true);
    expect(commands).toHaveBeenCalled();
    first.removeAttribute('search');
    await elementIsStable(first);
    expect(first.searchReady).toBe(false);
    expect(first.shadowRoot?.querySelector('.nve-code-search-marker')).toBeNull();
    expect(first.executeCommand('--find')).toBe(false);
  });

  it('retains native queries per pane and resource when the search attribute enables the capability', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.setAttribute('search', '');
    second.setAttribute('search', '');
    await expect.poll(() => first.searchReady && second.searchReady).toBe(true);
    first.executeCommand('--find');
    await expect.poll(() => first.shadowRoot?.querySelector('.nve-code-search-marker')).not.toBeNull();
    first.setSearchQuery({ search: 'answer', replace: 'renamed' });
    expect(getSearchQuery(viewFor(second).state).search).toBe('');
    first.src = 'file:///other.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    expect(getSearchQuery(viewFor(first).state).search).toBe('');
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    expect(getSearchQuery(viewFor(first).state)).toMatchObject({ search: 'answer', replace: 'renamed' });
    expect(first.searchQuery?.search).toBe('answer');
    expect(getSearchQuery(viewFor(second).state).search).toBe('');
  });

  it('cancels a pending find command when the capability is disabled before it opens', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const commands = vi.fn();
    first.addEventListener('command-availability-change', commands);
    first.setAttribute('search', '');
    expect(first.executeCommand('--find')).toBe(true);
    first.removeAttribute('search');
    await elementIsStable(first);
    expect(first.searchReady).toBe(false);
    expect(first.isCommandAvailable('--find')).toBe(false);
    expect(first.shadowRoot?.querySelector('.nve-code-search-marker')).toBeNull();
    expect(commands).toHaveBeenCalled();
  });

  it('routes public replace commands into shared history and guards read-only replacements', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.setAttribute('search', '');
    await expect.poll(() => first.searchReady).toBe(true);
    first.executeCommand('--find');
    await expect.poll(() => first.shadowRoot?.querySelector('.nve-code-search-marker')).not.toBeNull();
    first.setSearchQuery({ search: 'answer', replace: 'renamed' });
    expect(first.executeCommand('--replace-all')).toBe(true);
    await expect.poll(() => second.session?.snapshot.text).toBe('const renamed = 42;\n');
    first.src = 'file:///other.ts';
    await first.whenReady();
    expect(second.executeCommand('--undo')).toBe(true);
    expect(second.session?.snapshot.text).toBe('const answer = 42;\n');
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    first.readOnly = true;
    await elementIsStable(first);
    expect(first.isCommandAvailable('--find-next')).toBe(true);
    expect(first.isCommandAvailable('--replace-all')).toBe(false);
    expect(first.executeCommand('--replace-all')).toBe(false);
    expect(first.executeCommand('--replace-next')).toBe(false);
    expect(first.session?.snapshot.text).toBe('const answer = 42;\n');
  });

  it('shows native diagnostic explanations from focused keyboard commands in the top layer', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, provider } = setup;
    const capability = vi.fn(() => first.diagnosticsReady);
    first.addEventListener('capability-change', capability);
    first.setAttribute('diagnostics', '');
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    expect(capability.mock.results.some(result => result.value === true)).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Name explanation' }
    ]);
    expect(first.isCommandAvailable('--show-diagnostic')).toBe(false);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(true);
    const view = viewFor(first);
    view.focus();
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', bubbles: true, cancelable: true }));
    await expect
      .poll(() => first.shadowRoot?.querySelector('.cm-tooltip-lint')?.textContent)
      .toContain('Name explanation');
    expect(tooltipOpen(first)).toBe(true);
    expect(view.hasFocus).toBe(true);
    expect(first.isCommandAvailable('--show-diagnostic')).toBe(true);
    expect(first.shadowRoot?.querySelector('.nve-code-error[title]')).toBeNull();
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(tooltipOpen(first)).toBe(false);
    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F8', altKey: true, bubbles: true, cancelable: true })
    );
    expect(tooltipOpen(first)).toBe(true);
    first.removeAttribute('diagnostics');
    await elementIsStable(first);
    expect(first.diagnosticsReady).toBe(false);
    expect(first.isCommandAvailable('--show-diagnostic')).toBe(false);
    expect(first.shadowRoot?.querySelector('.nve-code-error')).toBeNull();
    expect(tooltipOpen(first)).toBe(false);
    expect(provider.diagnostics.batches).toHaveLength(1);
  });

  it('keeps current explanations open during unrelated contributions and reports', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, provider } = setup;
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Current explanation' }
    ]);
    first.reveal(8);
    expect(first.executeCommand('--show-diagnostic')).toBe(true);
    await expect
      .poll(() => first.shadowRoot?.querySelector('.cm-tooltip-lint')?.textContent)
      .toContain('Current explanation');
    publisher.replace('file:///other.ts', 'other-revision', [
      { id: 'other', from: 0, to: 1, severity: 'warning', message: 'Other file explanation' }
    ]);
    expect(tooltipOpen(first)).toBe(true);
    publisher.clear('file:///other.ts');
    expect(tooltipOpen(first)).toBe(true);
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Current explanation' }
    ]);
    expect(tooltipOpen(first)).toBe(true);
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Updated explanation' }
    ]);
    expect(tooltipOpen(first)).toBe(false);
    expect(first.executeCommand('--show-diagnostic')).toBe(true);
    await expect
      .poll(() => first.shadowRoot?.querySelector('.cm-tooltip-lint')?.textContent)
      .toContain('Updated explanation');
    publisher.clear(snapshot.uri);
    expect(tooltipOpen(first)).toBe(false);
    expect(first.isCommandAvailable('--show-diagnostic')).toBe(false);
  });

  it('waits for the view revision when another session observer publishes the next report first', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, provider } = setup;
    const lease = await provider.openText('file:///other.ts');
    const publisher = provider.diagnostics.createPublisher('early compiler');
    const stop = lease.session.subscribe(update => {
      if (update.kind === 'change') {
        publisher.replace(lease.session.snapshot.uri, lease.session.snapshot.revision, [
          { id: 'current', from: 0, to: 1, severity: 'error', message: 'Current early report' }
        ]);
      }
    });
    try {
      first.diagnostics = true;
      first.src = 'file:///other.ts';
      await first.whenReady();
      await expect.poll(() => first.diagnosticsReady).toBe(true);
      lease.session.writer!.apply({
        id: 'external',
        origin: 'external',
        expectedRevision: lease.session.snapshot.revision,
        edits: [{ from: 5, to: 5, insert: 'X' }]
      });
      expect(first.isCommandAvailable('--next-diagnostic')).toBe(true);
      first.reveal(0);
      expect(first.executeCommand('--show-diagnostic')).toBe(true);
      await expect
        .poll(() => first.shadowRoot?.querySelector('.cm-tooltip-lint')?.textContent)
        .toContain('Current early report');
    } finally {
      stop();
      lease.release();
    }
  });

  it('maps accepted diagnostics while fresh reports are pending after an edit in another pane', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second, provider } = setup;
    first.setAttribute('diagnostics', '');
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    const diagnostic = { id: 'name', from: 6, to: 12, severity: 'error', message: 'Name explanation' } as const;
    publisher.replace(snapshot.uri, 'old-revision', [diagnostic]);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(false);
    expect(first.shadowRoot?.querySelector('.nve-code-error')).toBeNull();
    publisher.replace(snapshot.uri, snapshot.revision, [diagnostic]);
    first.reveal(8);
    expect(first.executeCommand('--show-diagnostic')).toBe(true);
    expect(tooltipOpen(first)).toBe(true);
    second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '//' }] });
    expect(first.isCommandAvailable('--show-diagnostic')).toBe(true);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(true);
    expect(first.shadowRoot?.querySelector('.nve-code-error')?.textContent).toBe('answer');
    expect(tooltipOpen(first)).toBe(false);
    expect(provider.diagnostics.batches).toHaveLength(1);
    first.remove();
    second.remove();
    expect(provider.diagnostics.batches[0]?.diagnostics).toEqual([diagnostic]);
  });

  it('keeps mapped ranges through delayed old reports and accepts a fresh report including an empty result', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second, provider } = setup;
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Accepted report' }
    ]);
    second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '//' }] });
    expect(diagnosticRanges(first)).toEqual([{ from: 8, to: 14, message: 'Accepted report' }]);
    expect(provider.diagnostics.batches[0]?.revision).toBe(snapshot.revision);
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'late', from: 0, to: 5, severity: 'error', message: 'Delayed old report' }
    ]);
    expect(diagnosticRanges(first)).toEqual([{ from: 8, to: 14, message: 'Accepted report' }]);
    second.applyEdits({
      expectedRevision: second.session!.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: '/' }]
    });
    expect(diagnosticRanges(first)).toEqual([{ from: 9, to: 15, message: 'Accepted report' }]);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(true);
    const current = first.session!.snapshot;
    publisher.replace(current.uri, current.revision, [
      { id: 'fresh', from: 9, to: 15, severity: 'warning', message: 'Fresh report' }
    ]);
    expect(diagnosticRanges(first)).toEqual([{ from: 9, to: 15, message: 'Fresh report' }]);
    publisher.replace(current.uri, current.revision, []);
    expect(diagnosticRanges(first)).toEqual([]);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(false);
  });

  it('removes provisional diagnostics when the publisher calls clear', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second, provider } = setup;
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Accepted report' }
    ]);
    provider.diagnostics.createPublisher('other-file').replace('file:///other.ts', undefined, []);
    second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '//' }] });
    expect(diagnosticRanges(first)).toHaveLength(1);
    publisher.clear(snapshot.uri);
    expect(diagnosticRanges(first)).toEqual([]);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(false);
    expect(provider.diagnostics.batches).toHaveLength(1);
  });

  it('removes provisional diagnostics when the publisher calls dispose', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second, provider } = setup;
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const publisher = provider.diagnostics.createPublisher('compiler');
    const snapshot = first.session!.snapshot;
    publisher.replace(snapshot.uri, snapshot.revision, [
      { id: 'name', from: 6, to: 12, severity: 'error', message: 'Accepted report' }
    ]);
    provider.diagnostics.createPublisher('other-file').replace('file:///other.ts', undefined, []);
    second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '//' }] });
    expect(diagnosticRanges(first)).toHaveLength(1);
    publisher.dispose();
    expect(diagnosticRanges(first)).toEqual([]);
    expect(first.isCommandAvailable('--next-diagnostic')).toBe(false);
    expect(provider.diagnostics.batches).toHaveLength(1);
  });

  it('restores mapped cached diagnostics while new or re-enabled presentations reject old reports', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second, provider } = setup;
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    const snapshot = first.session!.snapshot;
    provider.diagnostics
      .createPublisher('compiler')
      .replace(snapshot.uri, snapshot.revision, [
        { id: 'name', from: 6, to: 12, severity: 'error', message: 'Accepted report' }
      ]);
    first.src = 'file:///other.ts';
    await first.whenReady();
    second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '//' }] });
    first.src = snapshot.uri;
    await first.whenReady();
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    expect(diagnosticRanges(first)).toEqual([{ from: 8, to: 14, message: 'Accepted report' }]);
    second.diagnostics = true;
    await expect.poll(() => second.diagnosticsReady).toBe(true);
    expect(diagnosticRanges(second)).toEqual([]);
    first.diagnostics = false;
    await elementIsStable(first);
    expect(diagnosticRanges(first)).toEqual([]);
    first.diagnostics = true;
    await expect.poll(() => first.diagnosticsReady).toBe(true);
    expect(diagnosticRanges(first)).toEqual([]);
    expect(provider.diagnostics.batches[0]?.revision).toBe(snapshot.revision);
  });
});

describe('editor native configuration interoperability', () => {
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

  async function installEditorExtensions(
    host: HTMLElement & { whenReady(): Promise<void> },
    extension: Extension
  ): Promise<() => void> {
    await host.whenReady();
    const engine = editorEngines.get(host);
    if (!engine) throw new Error('Missing native test view');
    const compartment = new Compartment();
    engine.view.dispatch({ effects: StateEffect.appendConfig.of(compartment.of(extension)) });
    return () => {
      if (editorEngines.get(host) === engine) engine.view.dispatch({ effects: compartment.reconfigure([]) });
    };
  }

  function viewFor(editor: HTMLElement) {
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing active editor engine');
    return engine.view;
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('uses installed native language data and restores the registered default language after uninstall', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.language = 'typescript';
    await first.updateComplete;
    const view = viewFor(first);
    await expect.poll(() => view.state.facet(languageFacet)).not.toBeNull();
    const defaultLanguage = view.state.facet(languageFacet);
    const nativeLanguage = LRLanguage.define({ parser: javascript, name: 'adapter-javascript' });
    const autocomplete = vi.fn(() => ({ from: 0, options: [{ label: 'native-language-candidate' }] }));
    const dispose = await installEditorExtensions(first, [nativeLanguage, nativeLanguage.data.of({ autocomplete })]);
    expect(view.state.facet(languageFacet)).toBe(nativeLanguage);
    expect(view.state.languageDataAt('autocomplete', 0)).toContain(autocomplete);
    first.completion = true;
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    first.reveal(0);
    first.executeCommand('--trigger-completion');
    await expect
      .poll(() => currentCompletions(view.state).map(option => option.label))
      .toContain('native-language-candidate');
    expect(autocomplete).toHaveBeenCalledTimes(1);
    dispose();
    expect(view.state.facet(languageFacet)).toBe(defaultLanguage);
    expect(view.state.languageDataAt('autocomplete', 0)).not.toContain(autocomplete);
  });

  it('updates active completion when its registered provider changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const provider = first.registerLanguageService(
      completionService(() => ({
        from: 0,
        to: 0,
        options: [{ label: 'before-provider-change' }]
      }))
    );
    first.completion = true;
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    first.reveal(0);
    first.executeCommand('--trigger-completion');
    const view = viewFor(first);
    await expect
      .poll(() => currentCompletions(view.state).map(option => option.label))
      .toContain('before-provider-change');
    const replacement = vi.fn(() => ({ from: 0, to: 0, options: [{ label: 'after-provider-change' }] }));
    provider.update(completionService(replacement));
    first.focus();
    await expect.poll(() => first.completionReady).toBe(true);
    await expect
      .poll(() => currentCompletions(view.state).map(option => option.label))
      .toContain('after-provider-change');
    expect(currentCompletions(view.state).map(option => option.label)).not.toContain('before-provider-change');
    expect(replacement).toHaveBeenCalledTimes(1);
  });
});
