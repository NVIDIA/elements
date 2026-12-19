// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SearchQuery, getSearchQuery, searchPanelOpen, setSearchQuery } from '@codemirror/search';
import { StateEffect } from '@codemirror/state';
import { showPanel } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { elementIsStable, removeFixture, createFixture } from '@internals/testing';
import { editorEngines } from '../editor-engine.js';
import { executeSearch } from './search.extension.js';
import { html } from 'lit';

import { MemoryCodeProvider } from '../../../resources/index.js';
import '../../../code-controller/define.js';
import '../../../code-editor/define.js';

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

function viewFor(editor: HTMLElement) {
  const engine = editorEngines.get(editor);
  if (!engine) throw new Error('Missing active editor engine');
  return engine.view;
}

async function searchFixture() {
  const setup = await editorFixture();
  setup.first.search = setup.second.search = true;
  await expect.poll(() => setup.first.searchReady && setup.second.searchReady).toBe(true);
  return setup;
}

function press(editor: HTMLElement, key: string, modifiers = {}) {
  viewFor(editor).contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...modifiers
    })
  );
}

describe('native search capability', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('requests consumer presentation without adding controls or moving editor focus', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const view = viewFor(first);
    const requested = vi.fn();
    first.addEventListener('find-request', requested);
    first.focus();
    expect(executeSearch(view, '--find')).toBe(true);
    expect(requested).toHaveBeenCalledOnce();
    expect(searchPanelOpen(view.state)).toBe(true);
    expect(view.dom.querySelector('input')).toBeNull();
    expect(view.dom.querySelector('.cm-panels')?.getBoundingClientRect().height).toBe(0);
    expect(view.hasFocus).toBe(true);
    expect(executeSearch(view, '--close-search')).toBe(true);
    expect(searchPanelOpen(view.state)).toBe(false);
    expect(executeSearch(view, '--close-search')).toBe(false);
    expect(executeSearch(view, 'unknown-command')).toBe(false);
  });

  it('routes Mod-f and invalid-query F3 through consumer Find requests', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first } = setup;
    const requested = vi.fn();
    first.addEventListener('find-request', requested);
    const mac = /Mac/u.test(navigator.platform);
    first.focus();
    press(first, 'f', { metaKey: mac, ctrlKey: !mac });
    await expect.poll(() => requested.mock.calls.length).toBe(1);
    expect(searchPanelOpen(viewFor(first).state)).toBe(true);
    first.setSearchQuery({ search: '[', regexp: true });
    press(first, 'F3');
    expect(requested).toHaveBeenCalledTimes(2);
    press(first, 'g', { metaKey: mac, ctrlKey: !mac, shiftKey: true });
    expect(requested).toHaveBeenCalledTimes(3);
  });

  it('keeps other native panels visible beside the hidden search lifecycle marker', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const view = viewFor(setup.first);
    executeSearch(view, '--find');
    const dom = document.createElement('div');
    dom.textContent = 'Consumer panel';
    view.dispatch({ effects: StateEffect.appendConfig.of(showPanel.of(() => ({ dom }))) });
    expect(dom.checkVisibility()).toBe(true);
    expect(dom.getBoundingClientRect().height).toBeGreaterThan(0);
  });

  it('reads native queries and preserves native-only options when patching from a companion', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const view = viewFor(first);
    const test = () => true;
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'answer', literal: true, test })) });
    expect(first.searchQuery?.search).toBe('answer');
    expect(first.setSearchQuery({ replace: 'name', wholeWord: true })).toBe(true);
    expect(getSearchQuery(view.state)).toMatchObject({
      search: 'answer',
      replace: 'name',
      literal: true,
      wholeWord: true,
      test
    });
    expect(second.searchQuery?.search).toBe('');
    expect(view.dom.querySelectorAll('.cm-searchMatch')).toHaveLength(1);
    first.executeCommand('--close-search');
    await expect.poll(() => view.dom.querySelectorAll('.cm-searchMatch').length).toBe(0);
    const changed = vi.fn();
    first.addEventListener('search-change', changed);
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'const' })) });
    expect(first.searchQuery?.search).toBe('const');
    await expect.poll(() => changed.mock.calls.length).toBe(1);
  });

  it('seeds native query from the current selection on repeated Find requests', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.setSearchQuery({ search: 'const' });
    viewFor(first).dispatch({ selection: { anchor: 6, head: 12 } });
    first.executeCommand('--find');
    await expect.poll(() => first.searchQuery?.search).toBe('answer');
  });

  it('uses native regular-expression replacements through shared history and guards invalid queries', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.applyEdits({
      expectedRevision: first.session!.snapshot.revision,
      edits: [{ from: 0, to: first.session!.snapshot.text.length, insert: 'item12 item34' }]
    });
    first.setSearchQuery({ search: 'item(\\d+)', regexp: true, replace: 'value$1' });
    expect(executeSearch(viewFor(first), '--replace-all')).toBe(true);
    expect(second.session?.snapshot.text).toBe('value12 value34');
    first.src = 'file:///other.ts';
    await first.whenReady();
    expect(second.executeCommand('--undo')).toBe(true);
    expect(second.session?.snapshot.text).toBe('item12 item34');
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    first.setSearchQuery({ search: '[' });
    expect(first.searchQuery?.valid).toBe(false);
    const before = first.session?.snapshot;
    const requested = vi.fn();
    first.addEventListener('find-request', requested);
    expect(executeSearch(viewFor(first), '--replace-all')).toBe(true);
    expect(requested).toHaveBeenCalledOnce();
    expect(first.session?.snapshot).toBe(before);
  });

  it('keeps find available while native replacements obey read-only state', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first } = setup;
    first.readOnly = true;
    await elementIsStable(first);
    const before = first.session?.snapshot;
    first.setSearchQuery({ search: 'answer', replace: 'renamed' });
    expect(executeSearch(viewFor(first), '--find-next')).toBe(true);
    expect(viewFor(first).state.selection.main.from).toBe(6);
    expect(executeSearch(viewFor(first), '--replace-next')).toBe(false);
    expect(executeSearch(viewFor(first), '--replace-all')).toBe(false);
    expect(first.session?.snapshot).toBe(before);
  });

  it('retains native queries per view and resource and clears them when search is disabled', async () => {
    const setup = await searchFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    first.setSearchQuery({ search: 'answer', caseSensitive: true, wholeWord: true, replace: 'name' });
    const original = first.searchQuery;
    first.src = 'file:///other.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    expect(first.searchQuery?.search).toBe('');
    first.src = 'file:///main.ts';
    await first.whenReady();
    await expect.poll(() => first.searchReady).toBe(true);
    expect(first.searchQuery).toEqual(original);
    expect(searchPanelOpen(viewFor(first).state)).toBe(true);
    expect(second.searchQuery?.search).toBe('');
    first.search = false;
    await elementIsStable(first);
    expect(first.searchQuery).toBeUndefined();
    expect(first.setSearchQuery({ search: 'ignored' })).toBe(false);
    first.search = true;
    await expect.poll(() => first.searchReady).toBe(true);
    expect(first.searchQuery?.search).toBe('');
  });
});
