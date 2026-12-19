// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { html } from 'lit';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { Transaction, EditorSelection } from '@codemirror/state';
import { EditorEngine, editorEngines } from './editor-engine.js';
import { EditingSurface } from './editing-surface.js';
import { TextSession } from '../resources/text-session.js';
import { MemoryCodeProvider } from '../../resources/index.js';
import type { CodeOutlineItem, CodeOutlineTarget } from './types.js';
import type { CodeDiagnosticSource, CodeResourceProvider, TextLease } from '../../resources/index.js';
import '../../code-input/define.js';

import '../../code-controller/define.js';
import '../../code-editor/define.js';

class TestEditingSurface extends EditingSurface {
  attach(lease: TextLease, provider: CodeResourceProvider, own?: (cleanup: () => void) => void) {
    return this.attachDocument(lease, provider, own);
  }

  get documentSession() {
    return this.attachedSession;
  }

  get documentProvider() {
    return this.attachedProvider;
  }

  override disconnectedCallback(): void {
    this.detachDocument();
    super.disconnectedCallback();
  }
}

customElements.define('test-editing-surface', TestEditingSurface);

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

describe('production editing ownership', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    vi.restoreAllMocks();
    if (fixture) removeFixture(fixture);
  });

  it('keeps symbol consumers independent of native geometry and resource authority', () => {
    expectTypeOf<
      HTMLElement & {
        getOutline(signal: AbortSignal): Promise<readonly CodeOutlineItem[]>;
        reveal(from: number, to?: number): void;
      }
    >().toExtend<CodeOutlineTarget>();
    expectTypeOf<CodeOutlineTarget>().not.toHaveProperty('session');
    expectTypeOf<CodeOutlineTarget>().not.toHaveProperty('provider');
  });

  it('honors native command cancellation and preserves the source event on Input', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///main', text: 'initial' }]);
    fixture = await createFixture(html`
      <nve-code-controller .provider=${provider}>
        <nve-code-input id="field" value="initial"></nve-code-input>
        <nve-code-editor id="resource" src="file:///main"></nve-code-editor>
      </nve-code-controller>
    `);
    const surface = fixture.querySelector('nve-code-input')!;
    await surface.whenReady();
    const button = document.createElement('button');
    button.setAttribute('commandfor', surface.id);
    button.setAttribute('command', '--select-all');
    fixture.append(button);
    surface.setSelections([{ anchor: 2, head: 2 }]);
    const observed: Event[] = [];
    surface.addEventListener('command', event => observed.push(event));
    const cancel = (event: Event) => event.preventDefault();
    fixture.addEventListener('command', cancel, { capture: true });
    button.click();
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 2, head: 2 }]);
    expect(observed).toHaveLength(1);
    expect(observed[0]?.defaultPrevented).toBe(true);
    fixture.removeEventListener('command', cancel, { capture: true });
    button.click();
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 7 }]);
    expect(observed).toHaveLength(2);
    expect(observed[1]?.defaultPrevented).toBe(true);
    expect(observed[1]?.bubbles).toBe(false);
    button.setAttribute('command', '--undo');
    button.click();
    expect(observed).toHaveLength(3);
    expect(observed[2]?.defaultPrevented).toBe(false);
    surface.setSelections([{ anchor: 3, head: 3 }]);
    const unrelated = document.createElement('span');
    surface.append(unrelated);
    const event = new CommandEvent('command', { command: '--select-all', bubbles: true, cancelable: true });
    unrelated.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(observed[3]).toBe(event);
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 3 }]);
    const synthetic = Object.assign(new Event('command', { cancelable: true }), { command: '--select-all' });
    surface.dispatchEvent(synthetic);
    expect(synthetic.defaultPrevented).toBe(false);
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 3 }]);
  });

  it('honors native command cancellation and preserves the source event on Editor', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///main', text: 'initial' }]);
    fixture = await createFixture(html`
      <nve-code-controller .provider=${provider}>
        <nve-code-input id="field" value="initial"></nve-code-input>
        <nve-code-editor id="resource" src="file:///main"></nve-code-editor>
      </nve-code-controller>
    `);
    const surface = fixture.querySelector('nve-code-editor')!;
    await surface.whenReady();
    const button = document.createElement('button');
    button.setAttribute('commandfor', surface.id);
    button.setAttribute('command', '--select-all');
    fixture.append(button);
    surface.setSelections([{ anchor: 2, head: 2 }]);
    const observed: Event[] = [];
    surface.addEventListener('command', event => observed.push(event));
    const cancel = (event: Event) => event.preventDefault();
    fixture.addEventListener('command', cancel, { capture: true });
    button.click();
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 2, head: 2 }]);
    expect(observed).toHaveLength(1);
    expect(observed[0]?.defaultPrevented).toBe(true);
    fixture.removeEventListener('command', cancel, { capture: true });
    button.click();
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 7 }]);
    expect(observed).toHaveLength(2);
    expect(observed[1]?.defaultPrevented).toBe(true);
    expect(observed[1]?.bubbles).toBe(false);
    button.setAttribute('command', '--undo');
    button.click();
    expect(observed).toHaveLength(3);
    expect(observed[2]?.defaultPrevented).toBe(false);
    surface.setSelections([{ anchor: 3, head: 3 }]);
    const unrelated = document.createElement('span');
    surface.append(unrelated);
    const event = new CommandEvent('command', { command: '--select-all', bubbles: true, cancelable: true });
    unrelated.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(observed[3]).toBe(event);
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 3 }]);
    const synthetic = Object.assign(new Event('command', { cancelable: true }), { command: '--select-all' });
    surface.dispatchEvent(synthetic);
    expect(synthetic.defaultPrevented).toBe(false);
    expect(surface.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 3 }]);
  });

  it('keeps a replacement attachment installed synchronously by old presentation cleanup', async () => {
    fixture = await createFixture(html`<test-editing-surface></test-editing-surface>`);
    const surface = fixture.querySelector<TestEditingSurface>('test-editing-surface')!;
    const seed = new TextSession({ uri: 'file:///seed', text: 'seed' });
    const abandoned = new TextSession({ uri: 'file:///abandoned', text: 'abandoned' });
    const replacement = new TextSession({ uri: 'file:///replacement', text: 'replacement' });
    const provider = new MemoryCodeProvider();
    let replace = false;
    let pending: Promise<() => void> | undefined;
    const session = {
      get snapshot() {
        return seed.snapshot;
      },
      subscribe(listener: Parameters<TextSession['subscribe']>[0]) {
        const stop = seed.subscribe(listener);
        return () => {
          stop();
          if (replace) {
            replace = false;
            pending = surface.attach({ session: replacement, release() {} }, provider);
          }
        };
      }
    };
    await surface.attach({ session, release() {} }, provider);
    replace = true;
    const cleanup = await surface.attach({ session: abandoned, release() {} }, new MemoryCodeProvider());
    await pending;
    cleanup();
    expect(surface.documentSession).toBe(replacement);
    expect(surface.documentProvider).toBe(provider);
    expect(editorEngines.get(surface)?.session).toBe(replacement);
    expect(surface.shadowRoot?.querySelector('.cm-content')?.textContent).toBe('replacement');
  });

  it('does not publish diagnostics or clear a replacement when an external getter rebinds and throws', async () => {
    fixture = await createFixture(html`<test-editing-surface></test-editing-surface>`);
    const surface = fixture.querySelector<TestEditingSurface>('test-editing-surface')!;
    const first = new TextSession({ uri: 'file:///first', text: 'first' });
    const replacement = new TextSession({ uri: 'file:///replacement', text: 'replacement' });
    const provider = new MemoryCodeProvider();
    let pending: Promise<() => void> | undefined;
    const reentrant: CodeResourceProvider = {
      resolveUri: uri => uri,
      openText: async () => ({ session: first, release() {} }),
      get diagnostics(): CodeDiagnosticSource | undefined {
        pending = surface.attach({ session: replacement, release() {} }, provider);
        throw new Error('Old diagnostics failed');
      }
    };
    await expect(surface.attach({ session: first, release() {} }, reentrant)).rejects.toThrow('Old diagnostics failed');
    await pending;
    expect(surface.documentSession).toBe(replacement);
    expect(surface.documentProvider).toBe(provider);
    expect(surface.diagnosticSource?.batches).toEqual([]);
    expect(editorEngines.get(surface)?.session).toBe(replacement);
  });

  it('distinguishes attempts reusing one lease through stale readiness and repeated cleanup', async () => {
    fixture = await createFixture(html`<test-editing-surface></test-editing-surface>`);
    const surface = fixture.querySelector<TestEditingSurface>('test-editing-surface')!;
    const session = new TextSession({ uri: 'file:///same', text: 'same' });
    const lease: TextLease = { session, release: vi.fn() };
    const provider = new MemoryCodeProvider();
    let finishKeyboard = () => {};
    const held = new Promise<void>(resolve => {
      finishKeyboard = resolve;
    });
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockImplementationOnce(() => held);
    let oldCleanup: (() => void) | undefined;
    const first = surface.attach(lease, provider, cleanup => {
      oldCleanup = cleanup;
    });
    await expect.poll(() => editorEngines.get(surface)?.session).toBe(session);
    const oldEngine = editorEngines.get(surface);
    await surface.attach(lease, provider);
    const currentEngine = editorEngines.get(surface);
    expect(currentEngine).not.toBe(oldEngine);
    oldCleanup?.();
    oldCleanup?.();
    finishKeyboard();
    await first;
    expect(surface.documentSession).toBe(session);
    expect(editorEngines.get(surface)).toBe(currentEngine);
    expect(lease.release).not.toHaveBeenCalled();
  });

  it('destroys the previous presentation if cleanup ownership registration throws and permits recovery', async () => {
    fixture = await createFixture(html`<test-editing-surface></test-editing-surface>`);
    const surface = fixture.querySelector<TestEditingSurface>('test-editing-surface')!;
    const session = new TextSession({ uri: 'file:///same', text: 'same' });
    const lease: TextLease = { session, release: vi.fn() };
    const provider = new MemoryCodeProvider();
    await surface.attach(lease, provider);
    await expect(
      surface.attach(lease, provider, () => {
        throw new Error('Ownership failed');
      })
    ).rejects.toThrow('Ownership failed');
    expect(surface.documentSession).toBeUndefined();
    expect(editorEngines.has(surface)).toBe(false);
    expect(surface.shadowRoot?.querySelector('.cm-content')).toBeNull();
    await surface.attach(lease, provider);
    expect(surface.documentSession).toBe(session);
    expect(editorEngines.get(surface)?.session).toBe(session);
  });

  it('observes external focus and publishes accepted changes at the associated Controller endpoint', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    setup.second.focus();
    await expect.poll(() => controller.activeEditorElement).toBe(setup.second);
    const contextual = vi.fn();
    const original = vi.fn();
    controller.addEventListener('document-change', event => {
      if (event.target === controller) contextual();
    });
    setup.second.addEventListener('document-change', original);
    const snapshot = setup.second.snapshot!;
    setup.second.applyEdits({ expectedRevision: snapshot.revision, edits: [{ from: 0, to: 0, insert: '// edit\n' }] });
    await expect.poll(() => contextual.mock.calls.length).toBe(1);
    expect(original).toHaveBeenCalledTimes(1);
    setup.first.focus();
    await expect.poll(() => controller.activeEditorElement).toBe(setup.first);
    const button = document.createElement('button');
    fixture.append(button);
    button.focus();
    expect(controller.activeEditorElement).toBe(setup.first);
  });

  it('keeps a nested private Input out of membership and preserves raw restoration strings', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    const input = document.createElement('nve-code-input');
    controller.append(input);
    await input.whenReady();
    controller.activeEditorElement = setup.second;
    input.focus();
    expect(controller.activeEditorElement).toBe(setup.second);
    input.formStateRestoreCallback('', 'restore');
    expect(input.value).toBe('');
    input.formStateRestoreCallback('{"mode":"resource","value":"source"}', 'restore');
    expect(input.value).toBe('{"mode":"resource","value":"source"}');
    expect(input).not.toHaveProperty('session');
    expect(input).not.toHaveProperty('src');
  });

  it('rejects stale association operations in the same turn before Lit updates', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    controller.activeEditorElement = setup.first;
    const snapshot = setup.first.snapshot!;
    setup.first.src = 'file:///other.ts';
    expect(setup.first.ready).toBe(false);
    expect(setup.first.session).toBeUndefined();
    expect(setup.first.applyEdits({ expectedRevision: snapshot.revision, edits: [] }).kind).toBe('rejected');
    expect(controller.isCommandAvailable('--select-all')).toBe(false);
    await setup.first.whenReady();
    expect(setup.first.snapshot?.text).toBe('other');
    controller.provider = new MemoryCodeProvider([{ uri: 'file:///other.ts', text: 'replacement authority' }]);
    expect(setup.first.session).toBeUndefined();
    expect(controller.executeCommand('--select-all')).toBe(false);
    await setup.first.whenReady();
    expect(setup.first.snapshot?.text).toBe('replacement authority');
  });

  it('honors reference over ID over eligible ancestor without unresolved fallback', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///a', text: 'a' }]);
    fixture = await createFixture(html`
      <nve-code-controller id="ancestor" .provider=${provider}>
        <div><nve-code-editor src="file:///a" commandfor="missing"></nve-code-editor></div>
      </nve-code-controller>
      <nve-code-controller id="explicit" .provider=${provider}></nve-code-controller>`);
    const editor = fixture.querySelector('nve-code-editor')!;
    await elementIsStable(editor);
    expect(editor.session).toBeUndefined();
    const explicit = fixture.querySelectorAll('nve-code-controller')[1]!;
    editor.commandForElement = explicit;
    await editor.whenReady();
    explicit.activeEditorElement = editor;
    expect(explicit.activeEditorElement).toBe(editor);
    editor.commandForElement = null;
    await elementIsStable(editor);
    expect(editor.session).toBeUndefined();
    editor.commandfor = '';
    await editor.whenReady();
    const ancestor = fixture.querySelector('nve-code-controller')!;
    ancestor.activeEditorElement = editor;
    expect(ancestor.activeEditorElement).toBe(editor);
  });

  it('supports cross-shadow references, external focus, and independent Controllers sharing authority', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const host = document.createElement('div');
    fixture.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const controller = document.createElement('nve-code-controller');
    controller.provider = setup.provider;
    shadow.append(controller);
    setup.first.commandForElement = controller;
    await setup.first.whenReady();
    setup.first.focus();
    await expect.poll(() => controller.activeEditorElement).toBe(setup.first);
    const other = fixture.querySelector('nve-code-controller')!;
    setup.second.focus();
    expect(other.activeEditorElement).toBe(setup.second);
    expect(controller.activeEditorElement).toBe(setup.first);
    expect(setup.first.session).toBe(setup.second.session);
  });

  it('keeps independent Find queries when the active view or observed resource changes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const controller = fixture.querySelector('nve-code-controller')!;
    setup.first.search = setup.second.search = true;
    await expect.poll(() => setup.first.searchReady && setup.second.searchReady).toBe(true);
    setup.first.setSearchQuery({ search: 'answer' });
    setup.second.setSearchQuery({ search: 'const' });
    const before = setup.first.getSelectionContext();
    const focus = document.activeElement;
    controller.activeEditorElement = setup.first;
    expect(controller.searchQuery?.search).toBe('answer');
    controller.activeEditorElement = setup.second;
    expect(controller.searchQuery?.search).toBe('const');
    expect(setup.first.searchQuery?.search).toBe('answer');
    expect(setup.first.getSelectionContext()).toEqual(before);
    expect(document.activeElement).toBe(focus);
  });

  it('applies local selection effects for canonical no-op document edits without shared revision or history', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const engine = editorEngines.get(setup.first)!;
    const before = setup.first.snapshot!;
    engine.view.dispatch({
      changes: { from: 0, to: 5, insert: before.text.slice(0, 5) },
      selection: EditorSelection.cursor(4)
    });
    expect(setup.first.snapshot).toBe(before);
    expect(setup.first.getSelectionContext()?.selections[0]?.anchor).toBe(4);
    expect(setup.first.isCommandAvailable('--undo')).toBe(false);
  });

  it('reconstructs presentation without rebinding the private field or committing pending change', async () => {
    fixture = await createFixture(
      html`<form><nve-code-input name="draft" value="initial" search label="Draft"></nve-code-input></form><button type="button">Elsewhere</button>`
    );
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    await expect.poll(() => input.searchReady).toBe(true);
    input.focus();
    input.setSearchQuery({ search: 'initial' });
    const engine = editorEngines.get(input)!;
    const session = engine.session;
    const change = vi.fn();
    input.addEventListener('change', change);
    engine.view.dispatch({
      changes: { from: 7, insert: ' edit' },
      selection: { anchor: 12 },
      annotations: Transaction.userEvent.of('input.type')
    });
    const context = input.getSelectionContext();
    expect(context?.snapshot).not.toHaveProperty('uri');
    engine.reconstruct();
    expect(engine.session).toBe(session);
    expect(input.value).toBe('initial edit');
    expect(input.getSelectionContext()).toEqual(context);
    expect(input.searchQuery?.search).toBe('initial');
    expect(change).not.toHaveBeenCalled();
    fixture.querySelector('button')!.focus();
    await expect.poll(() => change.mock.calls.length).toBe(1);
    expect(new FormData(fixture.querySelector('form')!).get('draft')).toBe('initial edit');
  });

  it('allows synchronous error recovery to Undo without stale native transaction bookkeeping', async () => {
    const source = new TextSession({ uri: 'file:///a', text: 'abc' });
    let reject = false;
    const session = {
      get snapshot() {
        return source.snapshot;
      },
      history: source.history,
      subscribe: source.subscribe.bind(source),
      writer: {
        apply: (request: Parameters<NonNullable<typeof source.writer>['apply']>[0]) =>
          reject ? { kind: 'rejected' as const, reason: 'readonly' as const } : source.writer!.apply(request)
      }
    };
    const provider: CodeResourceProvider = {
      resolveUri: uri => uri,
      openText: async () => ({ session, release() {} })
    };
    fixture = await createFixture(html`<nve-code-controller id="project" .provider=${provider}>
      <nve-code-editor src="file:///a"></nve-code-editor></nve-code-controller>`);
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    editor.applyEdits({ expectedRevision: source.snapshot.revision, edits: [{ from: 3, to: 3, insert: 'd' }] });
    reject = true;
    const errors = vi.fn(() => editor.executeCommand('--undo'));
    editor.addEventListener('code-error', errors);
    editorEngines.get(editor)!.view.dispatch({ changes: { from: 0, insert: 'rejected' } });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(source.snapshot.text).toBe('abc');
    expect(editorEngines.get(editor)!.view.state.doc.toString()).toBe('abc');
  });
  it('destroys presentation before releasing a superseded live association', async () => {
    const session = new TextSession({ uri: 'file:///a', text: 'a' });
    const release = vi.fn(() => {
      expect(editor.shadowRoot?.querySelector('.cm-content')).toBeNull();
      expect(editorEngines.has(editor)).toBe(false);
    });
    fixture = await createFixture(html`<nve-code-controller></nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    controller.provider = { resolveUri: uri => uri, openText: async () => ({ session, release }) };
    const editor = document.createElement('nve-code-editor');
    editor.src = 'file:///a';
    controller.append(editor);
    await editor.whenReady();
    editor.src = '';
    await elementIsStable(editor);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('unwinds synchronous native startup reentry before releasing its lease', async () => {
    const source = new TextSession({ uri: 'file:///a', text: 'a' });
    const order: string[] = [];
    let subscriptions = 0;
    fixture = await createFixture(html`<nve-code-controller></nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    const editor = document.createElement('nve-code-editor');
    const session = {
      get snapshot() {
        return source.snapshot;
      },
      writer: source.writer,
      subscribe: (listener: Parameters<typeof source.subscribe>[0]) => {
        const number = ++subscriptions;
        const stop = source.subscribe(listener);
        if (number === 2) editor.remove();
        return () => {
          order.push(`stop-${number}`);
          stop();
        };
      }
    };
    controller.provider = {
      resolveUri: uri => uri,
      openText: async () => ({
        session,
        release: () => {
          expect(editorEngines.has(editor)).toBe(false);
          expect(editor.shadowRoot?.querySelector('.cm-content')).toBeNull();
          order.push('release');
        }
      })
    };
    editor.src = 'file:///a';
    controller.append(editor);
    await expect(editor.whenReady()).rejects.toThrow();
    await expect.poll(() => order.includes('release')).toBe(true);
    expect(order.indexOf('stop-2')).toBeLessThan(order.indexOf('release'));
    expect(order.filter(value => value === 'release')).toHaveLength(1);
  });
  it('destroys owned DOM and releases once even when native observation cleanup throws', async () => {
    const source = new TextSession({ uri: 'file:///a', text: 'a' });
    let subscriptions = 0;
    const session = {
      get snapshot() {
        return source.snapshot;
      },
      writer: source.writer,
      subscribe: (listener: Parameters<typeof source.subscribe>[0]) => {
        const number = ++subscriptions;
        const stop = source.subscribe(listener);
        return () => {
          stop();
          if (number === 2) throw new Error('Consumer cleanup failed');
        };
      }
    };
    const release = vi.fn();
    fixture = await createFixture(html`<nve-code-controller></nve-code-controller>`);
    const controller = fixture.querySelector('nve-code-controller')!;
    controller.provider = { resolveUri: uri => uri, openText: async () => ({ session, release }) };
    const editor = document.createElement('nve-code-editor');
    editor.src = 'file:///a';
    controller.append(editor);
    await editor.whenReady();
    const errors = vi.fn();
    editor.addEventListener('code-error', errors);
    source.close();
    expect(editor.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(editor.getSelectionContext()).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledTimes(1);
    editor.remove();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('coalesces accepted document changes and reports command availability once per batch', async () => {
    fixture = await createFixture(html`<nve-code-input></nve-code-input>`);
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    await elementIsStable(input);
    const changed = vi.fn();
    const available = vi.fn();
    input.addEventListener('document-change', changed);
    input.addEventListener('command-availability-change', available);

    input.value = 'first';
    input.value = 'second';
    expect(input.executeCommand('--select-all')).toBe(true);
    expect(input.value).toBe('second');
    expect(changed).not.toHaveBeenCalled();

    await Promise.resolve();
    expect(changed).toHaveBeenCalledOnce();
    expect(available).toHaveBeenCalledOnce();
    expect(input.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 6 }]);
  });

  it('delivers edits made by an observer in a subsequent notification batch', async () => {
    fixture = await createFixture(html`<nve-code-input></nve-code-input>`);
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    await elementIsStable(input);
    const observed: string[] = [];
    input.addEventListener('document-change', () => {
      observed.push(input.value);
      if (input.value === 'first') input.value = 'observer edit';
    });

    input.value = 'first';
    await Promise.resolve();
    expect(observed).toEqual(['first']);
    expect(input.value).toBe('observer edit');
    await Promise.resolve();
    expect(observed).toEqual(['first', 'observer edit']);
  });

  it('drops pending source notifications when the surface disconnects', async () => {
    fixture = await createFixture(html`<nve-code-input></nve-code-input>`);
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    await elementIsStable(input);
    const changed = vi.fn();
    const available = vi.fn();
    input.addEventListener('document-change', changed);
    input.addEventListener('command-availability-change', available);

    input.value = 'accepted before disconnect';
    input.remove();
    await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
    expect(available).not.toHaveBeenCalled();
    expect(input.value).toBe('accepted before disconnect');
  });
});
