// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { isolateHistory } from '@codemirror/commands';
import { Compartment, EditorSelection, EditorState, StateEffect, StateField, Transaction } from '@codemirror/state';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { EditorEngine, editorEngines } from '../internal/editor/editor-engine.js';
import { synchronizedTransaction } from '../internal/resources/codemirror-session.js';
import { TextSession } from '../internal/resources/text-session.js';
import { MemoryCodeProvider } from '../resources/index.js';
import type { Extension } from '@codemirror/state';
import type { TextLease } from '../resources/index.js';
import type { CodeEditor } from './code-editor.js';
import '../code-controller/define.js';
import '../code-input/define.js';
import '../languages/javascript.js';
import './define.js';

describe('nve-code-editor', () => {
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

  it('keeps its source API resource bound without native presentation access', () => {
    expectTypeOf<CodeEditor['src']>().toBeString();
    expectTypeOf<CodeEditor>().toExtend<{
      setSelections(selections: readonly { anchor: number; head: number }[]): void;
    }>();
    expectTypeOf<CodeEditor>().not.toHaveProperty('value');
    expectTypeOf<CodeEditor>().not.toHaveProperty('editorView');
    expectTypeOf<CodeEditor>().not.toHaveProperty('getDocumentContext');
  });

  it('grows naturally and fills heights assigned through CSS, custom properties, grid, and flex', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const snapshot = first.session!.snapshot;
    first.applyEdits({
      expectedRevision: snapshot.revision,
      edits: [{ from: 0, to: snapshot.text.length, insert: 'const line = 1;\n'.repeat(80) }]
    });
    await elementIsStable(first);
    const surface = first.shadowRoot!.querySelector<HTMLElement>('.cm-editor')!;
    const scroller = first.shadowRoot!.querySelector<HTMLElement>('.cm-scroller')!;
    expect(first.getBoundingClientRect().height).toBeGreaterThan(400);
    first.style.height = '240px';
    await elementIsStable(first);
    expect(surface.getBoundingClientRect().height).toBeCloseTo(240, 0);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    first.style.height = '360px';
    await elementIsStable(first);
    expect(surface.getBoundingClientRect().height).toBeCloseTo(360, 0);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    first.style.removeProperty('height');
    first.style.setProperty('--height', '280px');
    await elementIsStable(first);
    expect(first.getBoundingClientRect().height).toBeCloseTo(280, 0);
    expect(surface.getBoundingClientRect().height).toBeCloseTo(280, 0);
  });

  it('fills the remaining height in a grid layout without growing past its container', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const snapshot = first.session!.snapshot;
    first.applyEdits({
      expectedRevision: snapshot.revision,
      edits: [{ from: 0, to: snapshot.length, insert: 'const line = 1;\n'.repeat(80) }]
    });
    const parent = document.createElement('div');
    const toolbar = document.createElement('div');
    toolbar.style.height = '40px';
    parent.append(toolbar, first);
    fixture.append(parent);
    first.style.setProperty('--min-height', '0');
    first.style.flex = '1';
    parent.style.cssText = 'display:grid;height:140px;grid-template-rows:auto minmax(0,1fr);flex-direction:column';
    await first.whenReady();
    await elementIsStable(first);
    const surface = first.shadowRoot!.querySelector<HTMLElement>('.cm-editor')!;
    const scroller = first.shadowRoot!.querySelector<HTMLElement>('.cm-scroller')!;
    expect(first.getBoundingClientRect().height).toBeCloseTo(100, 0);
    expect(surface.getBoundingClientRect().height).toBeCloseTo(100, 0);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
  });

  it('fills the remaining height in a flex layout without growing past its container', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const snapshot = first.session!.snapshot;
    first.applyEdits({
      expectedRevision: snapshot.revision,
      edits: [{ from: 0, to: snapshot.length, insert: 'const line = 1;\n'.repeat(80) }]
    });
    const parent = document.createElement('div');
    const toolbar = document.createElement('div');
    toolbar.style.height = '40px';
    parent.append(toolbar, first);
    fixture.append(parent);
    first.style.setProperty('--min-height', '0');
    first.style.flex = '1';
    parent.style.cssText = 'display:flex;height:140px;grid-template-rows:auto minmax(0,1fr);flex-direction:column';
    await first.whenReady();
    await elementIsStable(first);
    const surface = first.shadowRoot!.querySelector<HTMLElement>('.cm-editor')!;
    const scroller = first.shadowRoot!.querySelector<HTMLElement>('.cm-scroller')!;
    expect(first.getBoundingClientRect().height).toBeCloseTo(100, 0);
    expect(surface.getBoundingClientRect().height).toBeCloseTo(100, 0);
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
  });

  it('shares working text and undo across two views while retaining independent selections', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    expect(first.session).toBe(second.session);
    second.setSelections(
      [
        { anchor: 0, head: 5 },
        { anchor: 6, head: 12 }
      ],
      1
    );
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [{ from: 15, to: 17, insert: '100' }]
    });
    expect(second.session?.snapshot.text).toBe('const answer = 100;\n');
    expect(second.shadowRoot?.querySelector('.cm-content')?.textContent).toBe('const answer = 100;');
    expect(second.getSelectionContext()?.selections).toEqual([
      { anchor: 0, head: 5 },
      { anchor: 6, head: 12 }
    ]);
    expect(second.getSelectionContext()?.primary).toBe(1);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session?.snapshot.text).toBe('const answer = 42;\n');
    expect(first.executeCommand('--redo')).toBe(true);
    expect(second.session?.snapshot.text).toBe('const answer = 100;\n');
  });

  it('accepts actual typing and keeps shared history after the originating view disconnects', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.reveal(0, first.session!.snapshot.text.length);
    await userEvent.keyboard('typed text');
    await expect.poll(() => second.session?.snapshot.text).toBe('typed text');
    first.remove();
    expect(second.executeCommand('--undo')).toBe(true);
    expect(second.session?.snapshot.text).toBe('const answer = 42;\n');
    expect(second.getSelectionContext()?.snapshot.text).toBe('const answer = 42;\n');
  });

  it('switches resources and releases leases while keeping other views bound', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.src = 'file:///other.ts';
    await first.whenReady();
    expect(first.session?.snapshot.text).toBe('other');
    expect(second.session?.snapshot.text).toBe('const answer = 42;\n');
    second.remove();
    first.src = 'file:///main.ts';
    await first.whenReady();
    expect(first.session?.snapshot.text).toBe('const answer = 42;\n');
  });

  it('honors read-only views and native invoker commands', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.readOnly = true;
    await elementIsStable(first);
    expect(first.applyEdits({ expectedRevision: first.session!.snapshot.revision, edits: [] })).toEqual({
      kind: 'rejected',
      reason: 'readonly'
    });
    expect(first.executeCommand('--undo')).toBe(false);
    second.applyEdits({
      expectedRevision: second.session!.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: '//' }]
    });
    const button = globalThis.document.createElement('button');
    button.type = 'button';
    button.setAttribute('commandfor', 'second');
    button.setAttribute('command', '--undo');
    button.textContent = 'Undo';
    fixture.append(button);
    button.click();
    expect(first.session?.snapshot.text).toBe('const answer = 42;\n');
  });

  it('keeps untouched selections stable when undoing grouped edits at distant positions', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [{ from: 0, to: first.session!.snapshot.text.length, insert: '0123456789' }]
    });
    second.setSelections([{ anchor: 3, head: 6 }]);
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      historyGroup: 'gesture',
      edits: [{ from: 0, to: 0, insert: 'A' }]
    });
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      historyGroup: 'gesture',
      edits: [{ from: 10, to: 11, insert: 'B' }]
    });
    first.executeCommand('--undo');
    expect(first.session?.snapshot.text).toBe('0123456789');
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 6 }]);
  });

  it('preserves UTF-16 offsets when typing in a resource containing CRLF line endings', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [{ from: 0, to: first.session!.snapshot.text.length, insert: 'a\r\nb\r\n' }]
    });
    first.reveal(3, 4);
    await userEvent.keyboard('B');
    await expect.poll(() => second.session?.snapshot.text).toBe('a\r\nB\r\n');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 4, head: 4 }]);
  });
});

describe('nve-code-editor document attachment', () => {
  let fixture: HTMLElement;
  const cleanup: (() => void)[] = [];
  afterEach(() => {
    if (fixture) removeFixture(fixture);
    for (const release of cleanup.splice(0)) release();
  });

  it('retains membership and search on resource round trips but creates no document when src is cleared', async () => {
    const provider = new MemoryCodeProvider([
      { uri: 'memory:/a', text: 'alpha' },
      { uri: 'memory:/b', text: 'beta' }
    ]);
    fixture = await createFixture(
      html`<nve-code-controller .provider=${provider}><nve-code-editor src="memory:/a" search></nve-code-editor><nve-code-editor src="memory:/b" search></nve-code-editor></nve-code-controller>`
    );
    const controller = fixture.querySelector('nve-code-controller')!,
      [first, second] = [...fixture.querySelectorAll('nve-code-editor')];
    await Promise.all([first!.whenReady(), second!.whenReady()]);
    await expect.poll(() => first!.searchReady && second!.searchReady).toBe(true);
    controller.activeEditorElement = first!;
    first!.setSearchQuery({ search: 'alpha', replace: 'kept' });
    first!.src = 'memory:/b';
    await first!.whenReady();
    expect(controller.activeEditorElement).toBe(first);
    await expect.poll(() => first!.searchReady).toBe(true);
    first!.setSearchQuery({ search: 'beta' });
    first!.src = 'memory:/a';
    await first!.whenReady();
    await expect.poll(() => first!.searchReady).toBe(true);
    expect(first!.searchQuery?.search).toBe('alpha');
    expect(first!.searchQuery?.replace).toBe('kept');
    first!.src = '';
    await expect(first!.whenReady()).rejects.toThrow('resource and controller');
    expect(first!.session).toBeUndefined();
    expect(first!.getSelectionContext()).toBeUndefined();
    expect(first!.shadowRoot!.querySelector('.cm-content')).toBeNull();
    expect(controller.activeEditorElement).toBe(second);
  });

  it('releases obsolete acquisitions when abort is ignored without attaching them to the new document', async () => {
    const sessions = [
      new TextSession({ uri: 'memory:/a', text: 'old' }),
      new TextSession({ uri: 'memory:/b', text: 'current' })
    ];
    cleanup.push(...sessions.map(session => () => session.close()));
    const releases = [vi.fn(), vi.fn()],
      pending: { uri: string; resolve(lease: TextLease): void }[] = [];
    const provider = {
      resolveUri: (uri: string) => uri,
      openText: (uri: string) =>
        new Promise<TextLease>(resolve => {
          pending.push({ uri, resolve });
        })
    };
    fixture = await createFixture(
      html`<nve-code-controller .provider=${provider}><nve-code-editor src="memory:/a"></nve-code-editor></nve-code-controller>`
    );
    const editor = fixture.querySelector('nve-code-editor')!,
      obsolete = editor.whenReady().then(
        () => 'unexpected success',
        error => error.name
      );
    await expect.poll(() => pending.length).toBe(1);
    editor.src = 'memory:/b';
    const ready = editor.whenReady();
    await expect.poll(() => pending.length).toBe(2);
    pending[1]!.resolve({ session: sessions[1]!, release: releases[1]! });
    await ready;
    expect(await obsolete).toBe('AbortError');
    pending[0]!.resolve({ session: sessions[0]!, release: releases[0]! });
    await expect.poll(() => releases[0]!.mock.calls.length).toBe(1);
    expect(editor.session).toBe(sessions[1]);
    expect(editor.shadowRoot!.querySelector('.cm-content')!.textContent).toBe('current');
    expect(releases[1]).not.toHaveBeenCalled();
    editor.remove();
    expect(releases[1]).toHaveBeenCalledOnce();
  });

  it('keeps closed resources terminal across unrelated updates', async () => {
    const session = new TextSession({ uri: 'memory:/closed', text: 'close me' });
    cleanup.push(() => session.close());
    const release = vi.fn(),
      openText = vi.fn(async () => ({ session, release }));
    fixture = await createFixture(
      html`<nve-code-controller .provider=${{ resolveUri: (uri: string) => uri, openText }}><nve-code-editor src="memory:/closed"></nve-code-editor></nve-code-controller>`
    );
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    session.close();
    await expect.poll(() => editor.ready).toBe(false);
    editor.lineNumbers = true;
    await elementIsStable(editor);
    await expect(editor.whenReady()).rejects.toThrow();
    expect(openText).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    expect(editor.getSelectionContext()).toBeUndefined();
    expect(editor.shadowRoot!.querySelector('.cm-content')).toBeNull();
  });
});

describe('resource editor separation from forms', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });
  it('does not expose form controls or submit/reset shared resource text', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///main.ts', text: 'shared' }]);
    fixture = await createFixture(
      html`<form><nve-code-controller .provider=${provider}><nve-code-editor src="file:///main.ts" name="source" value="ignored" required></nve-code-editor></nve-code-controller></form>`
    );
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    expect('value' in editor).toBe(false);
    expect('defaultValue' in editor).toBe(false);
    expect('name' in editor).toBe(false);
    expect('required' in editor).toBe(false);
    expect('form' in editor).toBe(false);
    expect('checkValidity' in editor).toBe(false);
    expect('reset' in editor).toBe(false);
    expect([...new FormData(fixture.querySelector('form')!).entries()]).toEqual([]);
    const snapshot = editor.snapshot!;
    editor.applyEdits({
      expectedRevision: snapshot.revision,
      edits: [{ from: 0, to: snapshot.length, insert: 'edited' }]
    });
    fixture.querySelector('form')!.reset();
    expect(editor.session?.snapshot.text).toBe('edited');
  });
  it('keeps an editor with no resource unbound even inside a controller', async () => {
    fixture = await createFixture(
      html`<nve-code-controller><div><nve-code-editor value="not a resource"></nve-code-editor></div></nve-code-controller>`
    );
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.updateComplete;
    expect(editor.session).toBeUndefined();
    expect(editor.getSelectionContext()).toBeUndefined();
    expect(editor.shadowRoot?.querySelector('.cm-editor')).toBeNull();
    expect(editor.isCommandAvailable('--select-all')).toBe(false);
    await expect(editor.whenReady()).rejects.toThrow('resource');
  });
});

describe('code editor resource loading presentation', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((accept, fail) => {
      resolve = accept;
      reject = fail;
    });
    return { promise, resolve, reject };
  }

  let fixture: HTMLElement | undefined;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('presents the default indicator while acquiring source and clears busy state when editing is usable', async () => {
    const pending = deferred<TextLease>();
    const memory = new MemoryCodeProvider([{ uri: 'file:///main.ts', text: 'const answer = 42;' }]);
    fixture = await createFixture(html`
      <nve-code-controller id="loading-project" .provider=${{
        resolveUri: (value: string) => value,
        openText: () => pending.promise
      }}></nve-code-controller>
      <nve-code-editor commandfor="loading-project" src="file:///main.ts" label="Source"></nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    await elementIsStable(editor);
    expect(editor.loading).toBe(true);
    expect(editor.matches(':state(loading)')).toBe(true);
    expect(editor._internals.ariaBusy).toBe('true');
    const indicator = editor.shadowRoot!.querySelector('nve-progress-bar');
    expect(indicator?.shadowRoot?.querySelector('progress')).not.toBeNull();
    expect(editor.shadowRoot!.querySelector('[data-code-loading]')?.getAttribute('aria-hidden')).toBe('false');
    expect(editor.getSelectionContext()).toBeUndefined();
    pending.resolve(await memory.openText('file:///main.ts'));
    await editor.whenReady();
    await elementIsStable(editor);
    expect(editor.loading).toBe(false);
    expect(editor.matches(':state(loading)')).toBe(false);
    expect(editor._internals.ariaBusy).toBe('false');
    expect(editor.getSelectionContext()?.snapshot.text).toBe('const answer = 42;');
    expect(editor.shadowRoot!.querySelector('[data-code-loading]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('projects consumer loading content without moving it or changing focus', async () => {
    const pending = deferred<TextLease>();
    const memory = new MemoryCodeProvider([{ uri: 'file:///custom.ts', text: 'custom' }]);
    fixture = await createFixture(html`
      <button id="loading-trigger">Open source</button>
      <nve-code-controller id="custom-loading" .provider=${{
        resolveUri: (value: string) => value,
        openText: () => pending.promise
      }}></nve-code-controller>
      <nve-code-editor commandfor="custom-loading" src="file:///custom.ts">
        <span .slot=${'loading'}>Fetching source…</span>
      </nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    const trigger = fixture.querySelector<HTMLButtonElement>('#loading-trigger')!;
    trigger.focus();
    await elementIsStable(editor);
    const content = editor.querySelector('[slot=loading]');
    const slot = editor.shadowRoot!.querySelector<HTMLSlotElement>('slot[name=loading]')!;
    expect(slot.assignedElements()).toEqual([content]);
    await expect
      .poll(() => getComputedStyle(editor.shadowRoot!.querySelector('[data-code-loading]')!).visibility)
      .toBe('visible');
    expect(document.activeElement).toBe(trigger);
    pending.resolve(await memory.openText('file:///custom.ts'));
    await editor.whenReady();
    await elementIsStable(editor);
    expect(content?.parentElement).toBe(editor);
    expect(getComputedStyle(editor.shadowRoot!.querySelector('[data-code-loading]')!).visibility).toBe('hidden');
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps the latest resource busy when a superseded acquisition finishes', async () => {
    const first = deferred<TextLease>();
    const second = deferred<TextLease>();
    const memory = new MemoryCodeProvider([
      { uri: 'file:///first.ts', text: 'first' },
      { uri: 'file:///second.ts', text: 'second' }
    ]);
    const opened = vi.fn((uri: string) => (uri.endsWith('/first.ts') ? first.promise : second.promise));
    fixture = await createFixture(html`
      <nve-code-controller id="racing-loading" .provider=${{
        resolveUri: (value: string) => value,
        openText: opened
      }}></nve-code-controller>
      <nve-code-editor commandfor="racing-loading" src="file:///first.ts"></nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    await expect.poll(() => opened.mock.calls.length).toBe(1);
    editor.src = 'file:///second.ts';
    await expect.poll(() => opened.mock.calls.length).toBe(2);
    const lease = await memory.openText('file:///first.ts');
    const released = vi.fn(() => lease.release());
    first.resolve({ ...lease, release: released });
    await expect.poll(() => released.mock.calls.length).toBe(1);
    expect(editor.loading).toBe(true);
    expect(editor.getSelectionContext()).toBeUndefined();
    second.resolve(await memory.openText('file:///second.ts'));
    await editor.whenReady();
    expect(editor.loading).toBe(false);
    expect(editor.session?.snapshot.text).toBe('second');
  });

  it('ends loading on resource failure and on unresolved explicit association', async () => {
    const pending = deferred<TextLease>();
    fixture = await createFixture(html`
      <nve-code-controller id="failing-loading" .provider=${{
        resolveUri: (value: string) => value,
        openText: () => pending.promise
      }}></nve-code-controller>
      <nve-code-editor commandfor="failing-loading" src="file:///missing.ts"></nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    const errors = vi.fn();
    editor.addEventListener('code-error', errors);
    expect(editor.loading).toBe(true);
    const ready = editor.whenReady();
    pending.reject(new Error('Source unavailable'));
    await expect(ready).rejects.toThrow('Source unavailable');
    expect(editor.loading).toBe(false);
    expect(editor._internals.ariaBusy).toBe('false');
    expect(errors).toHaveBeenCalledOnce();
    editor.commandfor = 'unknown-provider';
    await expect(editor.whenReady()).rejects.toThrow('controller');
    expect(editor.loading).toBe(false);
    expect(editor.getSelectionContext()).toBeUndefined();
  });

  it('clears loading on disconnect without mounting a late result', async () => {
    const pending = deferred<TextLease>();
    const memory = new MemoryCodeProvider([{ uri: 'file:///detached.ts', text: 'detached' }]);
    fixture = await createFixture(html`
      <nve-code-controller id="detached-loading" .provider=${{
        resolveUri: (value: string) => value,
        openText: () => pending.promise
      }}></nve-code-controller>
      <nve-code-editor commandfor="detached-loading" src="file:///detached.ts"></nve-code-editor>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    expect(editor.loading).toBe(true);
    const ready = editor.whenReady();
    void ready.catch(() => {});
    editor.remove();
    expect(editor.loading).toBe(false);
    expect(editor._internals.ariaBusy).toBe('false');
    const lease = await memory.openText('file:///detached.ts');
    const released = vi.fn(() => lease.release());
    pending.resolve({ ...lease, release: released });
    await expect(ready).rejects.toThrow();
    await expect.poll(() => released.mock.calls.length).toBe(1);
    expect(released).toHaveBeenCalledOnce();
    expect(editor.getSelectionContext()).toBeUndefined();
  });
});

describe('nve-code-editor native shared history', () => {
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

  function nativeView(editor: CodeEditor) {
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing active editor engine');
    return engine.view;
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('undoes split edits chronologically and restores selection only in the invoking pane', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    first.setSelections([{ anchor: 0, head: 0 }]);
    nativeView(first).dispatch({
      changes: { from: 0, insert: 'X' },
      selection: { anchor: 1 },
      userEvent: 'input.type',
      annotations: isolateHistory.of('full')
    });
    const end = original.length + 1;
    second.setSelections([{ anchor: end, head: end }]);
    nativeView(second).dispatch({
      changes: { from: end, insert: 'Y' },
      selection: { anchor: end + 1 },
      userEvent: 'input.type',
      annotations: isolateHistory.of('full')
    });
    second.setSelections([{ anchor: 3, head: 3 }]);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(`X${original}`);
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: end, head: end }]);
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 3, head: 3 }]);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(original);
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 0 }]);
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: original.length, head: original.length }]);
  });

  it('keeps keyboard undo and redo on the shared session when the originating pane switches resources', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const session = first.session!;
    const original = session.snapshot.text;
    first.reveal(0);
    // Insert the multiline edit atomically so one Undo reverses the complete edit.
    await cdp().send('Input.insertText', { text: '// shared edit\n' });
    await expect.poll(() => session.snapshot.text).toBe(`// shared edit\n${original}`);
    first.src = 'file:///other.ts';
    await first.whenReady();
    expect(second.session).toBe(session);
    expect(second.isCommandAvailable('--undo')).toBe(true);
    second.reveal(0);
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    expect(session.snapshot.text).toBe(original);
    expect(second.isCommandAvailable('--redo')).toBe(true);
    await userEvent.keyboard(`{${modifier}>}{Shift>}z{/Shift}{/${modifier}}`);
    expect(session.snapshot.text).toBe(`// shared edit\n${original}`);
    expect(first.session!.snapshot.text).toBe('other');
    first.src = session.snapshot.uri;
    await first.whenReady();
    expect(first.session).toBe(session);
    expect(first.isCommandAvailable('--undo')).toBe(true);
  });

  it('keeps explicit cursor movement as a native typing history boundary', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    const view = nativeView(first);
    view.dispatch({ changes: { from: 0, insert: 'X' }, selection: { anchor: 1 }, userEvent: 'input.type' });
    view.dispatch({ selection: { anchor: 2 }, userEvent: 'select.pointer' });
    view.dispatch({ selection: { anchor: 1 }, userEvent: 'select.pointer' });
    view.dispatch({ changes: { from: 1, insert: 'Y' }, selection: { anchor: 2 }, userEvent: 'input.type' });
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(`X${original}`);
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(original);
  });

  it('uses native adjacent deletion grouping', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    first.setSelections([{ anchor: 5, head: 5 }]);
    const view = nativeView(first);
    view.dispatch({ changes: { from: 4, to: 5 }, selection: { anchor: 4 }, userEvent: 'delete.backward' });
    view.dispatch({ changes: { from: 3, to: 4 }, selection: { anchor: 3 }, userEvent: 'delete.backward' });
    expect(first.session!.snapshot.text).toBe(`con${original.slice(5)}`);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(original);
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 5, head: 5 }]);
    expect(second.isCommandAvailable('--undo')).toBe(false);
  });

  it('groups native multicursor typing and restores every historical selection', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    first.setSelections(
      [
        { anchor: 0, head: 0 },
        { anchor: 6, head: 6 }
      ],
      1
    );
    const view = nativeView(first);
    view.dispatch({
      changes: [
        { from: 0, insert: 'X' },
        { from: 6, insert: 'Y' }
      ],
      selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(8)], 1),
      userEvent: 'input.type'
    });
    view.dispatch({
      changes: [
        { from: 1, insert: 'x' },
        { from: 8, insert: 'y' }
      ],
      selection: EditorSelection.create([EditorSelection.cursor(2), EditorSelection.cursor(10)], 1),
      userEvent: 'input.type'
    });
    expect(first.session!.snapshot.text).toBe(`Xx${original.slice(0, 6)}Yy${original.slice(6)}`);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(original);
    expect(second.getSelectionContext()?.selections).toEqual([
      { anchor: 0, head: 0 },
      { anchor: 6, head: 6 }
    ]);
    expect(second.getSelectionContext()?.primary).toBe(1);
    expect(second.isCommandAvailable('--undo')).toBe(false);
  });

  it('maps local undo across excluded external edits', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    nativeView(first).dispatch({ changes: { from: 6, insert: 'LOCAL' }, userEvent: 'input.type' });
    const session = first.session!;
    expect(
      session.writer!.apply({
        id: 'remote-update',
        origin: 'remote',
        expectedRevision: session.snapshot.revision,
        edits: [{ from: 0, to: 0, insert: 'REMOTE' }],
        addToHistory: false
      }).kind
    ).toBe('applied');
    expect(second.executeCommand('--undo')).toBe(true);
    expect(session.snapshot.text).toBe(`REMOTE${original}`);
    expect(second.isCommandAvailable('--undo')).toBe(false);
    expect(first.executeCommand('--redo')).toBe(true);
    expect(session.snapshot.text).toBe(`REMOTE${original.slice(0, 6)}LOCAL${original.slice(6)}`);
  });

  it('honors source filters while applying authoritative changes to filtered panes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    const stop = await installEditorExtensions(
      second,
      EditorState.transactionFilter.of(tr => (tr.docChanged ? [] : tr))
    );
    nativeView(second).dispatch({ changes: { from: 0, insert: 'rejected' }, userEvent: 'input.type' });
    expect(first.session!.snapshot.text).toBe(original);
    nativeView(first).dispatch({ changes: { from: 0, insert: 'accepted' }, userEvent: 'input.type' });
    expect(first.session!.snapshot.text).toBe(`accepted${original}`);
    expect(nativeView(second).state.doc.toString()).toBe(`accepted${original}`);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(nativeView(first).state.doc.toString()).toBe(original);
    expect(nativeView(second).state.doc.toString()).toBe(original);
    stop();
  });

  it('accepts consecutive transactions in one native dispatch without invalidating their start states', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    const view = nativeView(first);
    const firstTransaction = view.state.update({
      changes: { from: 0, insert: 'X' },
      selection: { anchor: 1 },
      userEvent: 'input.type'
    });
    const secondTransaction = firstTransaction.state.update({
      changes: { from: 1, insert: 'Y' },
      selection: { anchor: 2 },
      userEvent: 'input.type'
    });
    view.dispatch([firstTransaction, secondTransaction]);
    expect(first.session!.snapshot.text).toBe(`XY${original}`);
    expect(view.state.doc.toString()).toBe(`XY${original}`);
    expect(nativeView(second).state.doc.toString()).toBe(`XY${original}`);
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 2, head: 2 }]);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.session!.snapshot.text).toBe(original);
    expect(second.getSelectionContext()?.selections).toEqual([{ anchor: 0, head: 0 }]);
    expect(second.isCommandAvailable('--undo')).toBe(false);
  });

  it('routes native input history requests through history retained after the source pane closes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.session!.snapshot.text;
    nativeView(first).dispatch({ changes: { from: 0, insert: 'typed' }, userEvent: 'input.type' });
    first.remove();
    const content = nativeView(second).contentDOM;
    const undo = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyUndo' });
    content.dispatchEvent(undo);
    expect(undo.defaultPrevented).toBe(true);
    expect(second.session!.snapshot.text).toBe(original);
    const redo = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyRedo' });
    content.dispatchEvent(redo);
    expect(redo.defaultPrevented).toBe(true);
    expect(second.session!.snapshot.text).toBe(`typed${original}`);
  });

  it('keeps local input events in their originating pane without replaying them in synchronized panes', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const events = StateField.define<readonly { event: string | undefined; synchronized: boolean }[]>({
      create: () => [],
      update: (value, transaction) =>
        transaction.docChanged
          ? [
              ...value,
              {
                event: transaction.annotation(Transaction.userEvent),
                synchronized: transaction.annotation(synchronizedTransaction) === true
              }
            ]
          : value
    });
    await Promise.all([installEditorExtensions(setup.first, events), installEditorExtensions(setup.second, events)]);
    nativeView(setup.first).dispatch({ changes: { from: 0, insert: 'X' }, userEvent: 'input.type' });
    setup.first.executeCommand('--undo');
    expect(nativeView(setup.second).state.field(events)).toEqual([
      { event: undefined, synchronized: true },
      { event: undefined, synchronized: true }
    ]);
    expect(nativeView(setup.first).state.field(events)[0]).toEqual({ event: 'input.type', synchronized: false });
    expect(setup.second.isCommandAvailable('--undo')).toBe(false);
  });
});

describe('code-editor presentation integration', () => {
  let fixture: HTMLElement;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('resolves syntax and caret tokens in the light theme', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'app:///source.js', text: 'export const answer = 42;' }]);
    fixture = await createFixture(html`
      <main nve-theme="light inter">
        <nve-code-controller .provider=${provider}>
          <nve-code-editor src="app:///source.js" language="javascript" label="Source code"></nve-code-editor>
        </nve-code-controller>
      </main>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    await elementIsStable(editor);
    await expect.poll(() => editor.shadowRoot!.querySelector('.nve-code-keyword')?.textContent).toBe('export');
    editor.focus();
    const content = editor.shadowRoot!.querySelector<HTMLElement>('.cm-content')!;
    const foreground = getComputedStyle(content).color;
    const keyword = content.querySelector('.nve-code-keyword')!;
    expect(foreground).not.toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(keyword).color).not.toBe(foreground);
    if (getComputedStyle(content).caretColor === 'rgba(0, 0, 0, 0)') {
      // Native drawSelection paints a border cursor when it hides the browser caret.
      await expect
        .poll(() => {
          const cursor = editor.shadowRoot!.querySelector<HTMLElement>('.cm-cursor');
          if (!cursor) return undefined;
          const style = getComputedStyle(cursor);
          return {
            visible: cursor.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
            color: style.borderLeftColor,
            border: style.borderLeftStyle,
            width: Number.parseFloat(style.borderLeftWidth) > 0,
            height: cursor.getBoundingClientRect().height > 0
          };
        })
        .toEqual({ visible: true, color: foreground, border: 'solid', width: true, height: true });
    } else {
      expect(getComputedStyle(content).caretColor).toBe(foreground);
    }
    editor.readOnly = true;
    await elementIsStable(editor);
    editor.focus();
    expect(editor.shadowRoot!.activeElement).toBe(content);
  });
  it('resolves syntax and caret tokens in the dark theme', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'app:///source.js', text: 'export const answer = 42;' }]);
    fixture = await createFixture(html`
      <main nve-theme="dark inter">
        <nve-code-controller .provider=${provider}>
          <nve-code-editor src="app:///source.js" language="javascript" label="Source code"></nve-code-editor>
        </nve-code-controller>
      </main>
    `);
    const editor = fixture.querySelector('nve-code-editor')!;
    await editor.whenReady();
    await elementIsStable(editor);
    await expect.poll(() => editor.shadowRoot!.querySelector('.nve-code-keyword')?.textContent).toBe('export');
    editor.focus();
    const content = editor.shadowRoot!.querySelector<HTMLElement>('.cm-content')!;
    const foreground = getComputedStyle(content).color;
    const keyword = content.querySelector('.nve-code-keyword')!;
    expect(foreground).not.toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(keyword).color).not.toBe(foreground);
    if (getComputedStyle(content).caretColor === 'rgba(0, 0, 0, 0)') {
      // Native drawSelection paints a border cursor when it hides the browser caret.
      await expect
        .poll(() => {
          const cursor = editor.shadowRoot!.querySelector<HTMLElement>('.cm-cursor');
          if (!cursor) return undefined;
          const style = getComputedStyle(cursor);
          return {
            visible: cursor.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
            color: style.borderLeftColor,
            border: style.borderLeftStyle,
            width: Number.parseFloat(style.borderLeftWidth) > 0,
            height: cursor.getBoundingClientRect().height > 0
          };
        })
        .toEqual({ visible: true, color: foreground, border: 'solid', width: true, height: true });
    } else {
      expect(getComputedStyle(content).caretColor).toBe(foreground);
    }
    editor.readOnly = true;
    await elementIsStable(editor);
    editor.focus();
    expect(editor.shadowRoot!.activeElement).toBe(content);
  });
});

describe('editor resource view restoration', () => {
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

  function viewFor(editor: HTMLElement) {
    const engine = editorEngines.get(editor);
    if (!engine) throw new Error('Missing active editor engine');
    return engine.view;
  }

  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('maps cached selections through edits at distant positions in another split view', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [{ from: 0, to: first.session!.snapshot.text.length, insert: 'abcdef' }]
    });
    first.setSelections([{ anchor: 2, head: 4 }]);
    first.src = 'file:///other.ts';
    await first.whenReady();
    second.applyEdits({
      expectedRevision: second.session!.snapshot.revision,
      edits: [
        { from: 0, to: 0, insert: '++' },
        { from: 5, to: 6, insert: '' }
      ]
    });
    first.src = 'file:///main.ts';
    await first.whenReady();
    expect(viewFor(first).state.doc.toString()).toBe('++abcde');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 4, head: 6 }]);
  });

  it('retains multiple selections and their primary range after a resource round trip', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.setSelections(
      [
        { anchor: 0, head: 5 },
        { anchor: 6, head: 12 },
        { anchor: 17, head: 15 }
      ],
      1
    );
    first.src = 'file:///other.ts';
    await first.whenReady();
    first.src = 'file:///main.ts';
    await first.whenReady();
    expect(first.getSelectionContext()?.selections).toEqual([
      { anchor: 0, head: 5 },
      { anchor: 6, head: 12 },
      { anchor: 17, head: 15 }
    ]);
    expect(first.getSelectionContext()?.primary).toBe(1);
  });

  it('maps retained selections through accepted edits to an inactive resource', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.setSelections(
      [
        { anchor: 0, head: 5 },
        { anchor: 6, head: 12 },
        { anchor: 17, head: 15 }
      ],
      1
    );
    first.src = 'file:///other.ts';
    await first.whenReady();
    second.applyEdits({
      expectedRevision: second.session!.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: '//' }]
    });
    first.src = 'file:///main.ts';
    await first.whenReady();
    expect(first.getSelectionContext()?.selections).toEqual([
      { anchor: 2, head: 7 },
      { anchor: 8, head: 14 },
      { anchor: 19, head: 17 }
    ]);
    expect(first.getSelectionContext()?.primary).toBe(1);
  });

  it('restores independent viewports after a resource round trip', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    for (const editor of [first, second]) {
      editor.style.setProperty('--height', '160px');
      editor.style.setProperty('--min-height', '0');
      editor.style.width = '260px';
    }
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [
        {
          from: 0,
          to: first.session!.snapshot.text.length,
          insert: Array.from({ length: 200 }, (_, index) => `line ${index}: ${'long content '.repeat(20)}`).join('\n')
        }
      ]
    });
    const settle = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    };
    const viewport = (editor: HTMLElement) => {
      const view = viewFor(editor);
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop - view.documentPadding.top);
      return {
        text: view.state.doc.lineAt(block.from).text,
        offset: view.documentTop + block.top - view.scrollDOM.getBoundingClientRect().top,
        left: view.scrollDOM.scrollLeft
      };
    };
    await expect
      .poll(() => viewFor(first).scrollDOM.scrollHeight - viewFor(first).scrollDOM.clientHeight)
      .toBeGreaterThan(1500);
    viewFor(first).scrollDOM.scrollTop = 1000;
    viewFor(first).scrollDOM.scrollLeft = 80;
    viewFor(second).scrollDOM.scrollTop = 200;
    await settle();
    const before = viewport(first);
    const otherBefore = viewport(second);
    expect(before.left).toBe(80);
    expect(before.text).not.toBe(otherBefore.text);
    first.src = 'file:///other.ts';
    await first.whenReady();
    await settle();
    const otherWhileAway = viewport(second);
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => viewport(first).text).toBe(before.text);
    await settle();
    const after = viewport(first);
    expect(after.text).toBe(before.text);
    expect(after.offset).toBeCloseTo(before.offset, 0);
    expect(after.left).toBe(before.left);
    expect(viewport(second)).toEqual(otherWhileAway);
    expect(viewport(second)).toEqual(otherBefore);
  });

  it('maps the retained viewport through background edits without changing the other view', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    for (const editor of [first, second]) {
      editor.style.setProperty('--height', '160px');
      editor.style.setProperty('--min-height', '0');
      editor.style.width = '260px';
    }
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [
        {
          from: 0,
          to: first.session!.snapshot.text.length,
          insert: Array.from({ length: 200 }, (_, index) => `line ${index}: ${'long content '.repeat(20)}`).join('\n')
        }
      ]
    });
    const settle = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    };
    const viewport = (editor: HTMLElement) => {
      const view = viewFor(editor);
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop - view.documentPadding.top);
      return {
        text: view.state.doc.lineAt(block.from).text,
        offset: view.documentTop + block.top - view.scrollDOM.getBoundingClientRect().top,
        left: view.scrollDOM.scrollLeft
      };
    };
    await expect
      .poll(() => viewFor(first).scrollDOM.scrollHeight - viewFor(first).scrollDOM.clientHeight)
      .toBeGreaterThan(1500);
    viewFor(first).scrollDOM.scrollTop = 1000;
    viewFor(first).scrollDOM.scrollLeft = 80;
    viewFor(second).scrollDOM.scrollTop = 200;
    await settle();
    const before = viewport(first);
    const otherBefore = viewport(second);
    expect(before.left).toBe(80);
    expect(before.text).not.toBe(otherBefore.text);
    first.src = 'file:///other.ts';
    await first.whenReady();
    second.applyEdits({
      expectedRevision: second.session!.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: 'inserted above the retained viewport\n'.repeat(20) }]
    });
    await settle();
    const otherWhileAway = viewport(second);
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => viewport(first).text).toBe(before.text);
    await settle();
    const after = viewport(first);
    expect(after.text).toBe(before.text);
    expect(after.offset).toBeCloseTo(before.offset, 0);
    expect(after.left).toBe(before.left);
    expect(viewport(second)).toEqual(otherWhileAway);
  });
  it('drops obsolete executable extension fields before mapping inactive edits', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    let updates = 0;
    const executable = StateField.define({
      create: () => 0,
      update: value => {
        updates++;
        return value;
      }
    });
    await installEditorExtensions(setup.first, executable);
    setup.first.src = 'file:///other.ts';
    await setup.first.whenReady();
    const before = updates;
    setup.second.applyEdits({
      expectedRevision: setup.second.snapshot!.revision,
      edits: [{ from: 0, to: 0, insert: '// retained edit\n' }]
    });
    expect(updates).toBe(before);
    setup.first.src = 'file:///main.ts';
    await setup.first.whenReady();
    expect(setup.first.snapshot?.text).toBe(setup.second.snapshot?.text);
    expect(viewFor(setup.first).state.field(executable, false)).toBeUndefined();
  });
});

describe('nve-code-editor keyboard readiness', () => {
  let fixture: HTMLElement | undefined;
  let provider: MemoryCodeProvider | undefined;
  let releaseConfiguration: (() => void) | undefined;
  afterEach(() => {
    releaseConfiguration?.();
    releaseConfiguration = undefined;
    if (fixture) removeFixture(fixture);
    provider?.dispose();
    vi.restoreAllMocks();
  });

  async function mount(closeBrackets = true, onCapability?: (source: CodeEditor) => void) {
    fixture = await createFixture(html`<form></form>`);
    const form = fixture.querySelector('form')!;
    provider = new MemoryCodeProvider([
      { uri: 'app:///keyboard', text: '' },
      { uri: 'app:///other', text: 'other' }
    ]);
    const controller = document.createElement('nve-code-controller');
    controller.provider = provider;
    form.append(controller);
    const source = document.createElement('nve-code-editor');
    source.commandForElement = controller;
    source.src = 'app:///keyboard';
    source.label = 'Keyboard source';
    source.closeBrackets = closeBrackets;
    source.completion = true;
    if (onCapability) source.addEventListener('capability-change', () => onCapability(source), { once: true });
    form.append(source);
    const readiness = source.whenReady();
    void readiness.catch(() => {});
    return { source, readiness };
  }

  it('has editor pairing installed at readiness without warming completion', async () => {
    const { source, readiness } = await mount();
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    // No native-facet polling or extra readiness wait precedes the first input.
    source.focus();
    await userEvent.keyboard('(');
    expect(source.snapshot?.text).toBe('()');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(new FormData(fixture!.querySelector('form')!).get('source')).toBe(null);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.snapshot?.text).toBe('');
    const value = new FormData(fixture!.querySelector('form')!).get('source');
    expect(value).toBe(null);
  });

  it('respects editor pairing disabled before connection', async () => {
    const { source, readiness } = await mount(false);
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.snapshot?.text).toBe('(');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(new FormData(fixture!.querySelector('form')!).get('source')).toBe(null);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.snapshot?.text).toBe('');
  });

  it('uses the latest editor pairing setting while readiness settles', async () => {
    const { source, readiness } = await mount();
    source.closeBrackets = false;
    await readiness;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.snapshot?.text).toBe('(');
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.snapshot?.text).toBe('');
  });

  it('honors editor pairing disabled by its initial capability callback', async () => {
    let readyAtCallback: boolean | undefined;
    const { source, readiness } = await mount(true, current => {
      readyAtCallback = current.ready;
      current.closeBrackets = false;
    });
    await readiness;
    expect(readyAtCallback).toBe(false);
    expect(source.ready).toBe(true);
    expect(source.closeBrackets).toBe(false);
    expect(source.completionReady).toBe(false);
    source.focus();
    await userEvent.keyboard('(');
    expect(source.snapshot?.text).toBe('(');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.snapshot?.text).toBe('');
  });

  it('rejects editor readiness when its initial capability callback disconnects it', async () => {
    let readyAtCallback: boolean | undefined;
    const { source, readiness } = await mount(true, current => {
      readyAtCallback = current.ready;
      current.remove();
    });
    await expect(readiness).rejects.toThrow();
    expect(readyAtCallback).toBe(false);
    expect(source.ready).toBe(false);
    expect(source.isConnected).toBe(false);
    expect(source.getSelectionContext()).toBeUndefined();
    expect(source.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(source.executeCommand('--undo')).toBe(false);
  });
  it('keeps attachment readiness pending until its owned keyboard configuration completes', async () => {
    let entered = false;
    const configured = EditorEngine.prototype.whenKeyboardConfigured;
    const pending = new Promise<void>(resolve => {
      releaseConfiguration = resolve;
    });
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockImplementationOnce(async function (
      this: EditorEngine
    ) {
      entered = true;
      await configured.call(this);
      await pending;
    });
    const { source, readiness } = await mount();
    let settled = false;
    void readiness.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      }
    );

    await expect.poll(() => entered).toBe(true);
    expect(source.ready).toBe(false);
    expect(settled).toBe(false);
    releaseConfiguration!();
    await readiness;
    source.focus();
    await userEvent.keyboard('(');
    expect(source.snapshot?.text).toBe('()');
    expect(source.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(source.executeCommand('--undo')).toBe(true);
    expect(source.snapshot?.text).toBe('');
  });

  it('does not attach a pending keyboard configuration after the source changes resources', async () => {
    let entered = false;
    const configured = EditorEngine.prototype.whenKeyboardConfigured;
    const pending = new Promise<void>(resolve => {
      releaseConfiguration = resolve;
    });
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockImplementationOnce(async function (
      this: EditorEngine
    ) {
      entered = true;
      await configured.call(this);
      await pending;
    });
    const { source, readiness } = await mount();

    await expect.poll(() => entered).toBe(true);
    source.src = 'app:///other';
    await source.whenReady();
    expect(source.snapshot?.text).toBe('other');
    releaseConfiguration!();
    await expect(readiness).rejects.toThrow();
    expect(source.ready).toBe(true);
    expect(source.snapshot?.text).toBe('other');
    expect(source.shadowRoot?.querySelectorAll('.cm-editor')).toHaveLength(1);
  });

  it('tears down rejected keyboard configuration and keeps the attachment terminal', async () => {
    vi.spyOn(EditorEngine.prototype, 'whenKeyboardConfigured').mockRejectedValueOnce(
      new Error('Keyboard configuration failed')
    );
    const { source, readiness } = await mount();
    const reported = vi.fn();
    source.addEventListener('code-error', reported);

    await expect(readiness).rejects.toThrow('Keyboard configuration failed');
    expect(source.ready).toBe(false);
    expect(source.shadowRoot?.querySelector('.cm-content')).toBeNull();
    expect(reported).toHaveBeenCalledOnce();
    source.lineNumbers = true;
    await elementIsStable(source);
    await expect(source.whenReady()).rejects.toThrow();
    expect(source.ready).toBe(false);
  });
});

describe('nve-code-editor pending completion', () => {
  let fixture: HTMLElement | undefined;
  let releaseSuggestions: (() => void) | undefined;
  let memory: MemoryCodeProvider | undefined;
  afterEach(() => {
    releaseSuggestions?.();
    releaseSuggestions = undefined;
    if (fixture) removeFixture(fixture);
    memory?.dispose();
  });

  it('keeps typing and Undo usable while suggestions are pending, then accepts a current suggestion', async () => {
    const suggestions = new Promise<void>(resolve => {
      releaseSuggestions = resolve;
    });
    fixture = await createFixture(html`<form></form>`);
    const form = fixture.querySelector('form')!;
    const source = document.createElement('nve-code-editor');
    source.label = 'Source code';
    source.closeBrackets = true;
    source.completion = true;
    memory = new MemoryCodeProvider([{ uri: 'app:///source', text: 'con' }]);
    const controller = document.createElement('nve-code-controller');
    controller.id = 'project';
    controller.provider = memory;
    source.commandForElement = controller;
    source.src = 'app:///source';
    controller.append(source);
    let calls = 0;
    controller.registerLanguageService({
      completion: async params => {
        calls++;
        await suggestions;
        return [
          {
            label: 'console',
            textEdit: { range: { start: { line: 0, character: 0 }, end: params.position }, newText: 'console' }
          }
        ];
      }
    });
    const complete = document.createElement('button');
    complete.type = 'button';
    complete.setAttribute('commandfor', 'project');
    complete.setAttribute('command', '--trigger-completion');
    form.append(controller, complete);
    const readiness = source.whenReady();

    await readiness;
    controller.activeEditorElement = source;
    expect(source.ready).toBe(true);
    expect(source.completionReady).toBe(false);
    expect(calls).toBe(0);
    source.setSelections([{ anchor: 3, head: 3 }]);
    expect(controller.isCommandAvailable('--trigger-completion')).toBe(true);
    await userEvent.click(complete);
    await expect.poll(() => calls).toBeGreaterThan(0);
    source.focus();
    await userEvent.keyboard('x');
    expect(source.snapshot?.text).toBe('conx');
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    await userEvent.keyboard(`{${modifier}>}z{/${modifier}}`);
    await expect.poll(() => source.snapshot?.text).toBe('con');
    expect(source.shadowRoot?.querySelector('.cm-tooltip-autocomplete')).toBeNull();
    releaseSuggestions!();
    expect(source.executeCommand('--trigger-completion')).toBe(true);
    await expect.poll(() => source.shadowRoot?.querySelector('.cm-completionLabel')?.textContent).toBe('console');
    const suggestion = source.shadowRoot!.querySelector<HTMLElement>('.cm-completionLabel')!;
    await userEvent.click(suggestion);
    await expect.poll(() => source.snapshot?.text).toBe('console');
    expect(calls).toBeGreaterThan(0);
  });
});
