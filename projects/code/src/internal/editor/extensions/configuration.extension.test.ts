// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import { afterEach, describe, expect, it } from 'vitest';
import { elementIsStable, removeFixture, createFixture } from '@internals/testing';
import { userEvent } from 'vitest/browser';
import { editorEngines } from '../editor-engine.js';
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

function stateFor(editor: HTMLElement) {
  const engine = editorEngines.get(editor);
  if (!engine) throw new Error('Missing active editor engine');
  return engine.view.state;
}

describe('editor indentation and bracket configuration', () => {
  let fixture: HTMLElement;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  it('pairs actual typed brackets, keeps the caret inside, and respects disabling pairing', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    setDocumentText(first, '');
    first.focus();
    // Enabled pairing is installed before attachment readiness.
    expect(stateFor(first).facet(EditorView.inputHandler).length).toBeGreaterThan(0);
    first.reveal(0);
    await userEvent.keyboard('(');
    await expect.poll(() => first.snapshot?.text).toBe('()');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.snapshot?.text).toBe('');
    first.closeBrackets = false;
    await elementIsStable(first);
    expect(stateFor(first).facet(EditorView.inputHandler)).toHaveLength(0);
    first.reveal(0);
    await userEvent.keyboard('(');
    await expect.poll(() => first.snapshot?.text).toBe('(');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 1, head: 1 }]);
  });

  it('has native Enter indentation configured when document attachment becomes ready', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first } = setup;
    setDocumentText(first, '  alpha');
    first.reveal(first.snapshot!.length);
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => first.snapshot?.text).toBe('  alpha\n  ');
    expect(first.getSelectionContext()?.selections).toEqual([{ anchor: 10, head: 10 }]);
    expect(first.executeCommand('--undo')).toBe(true);
    expect(first.snapshot?.text).toBe('  alpha');
  });

  it('keeps indentation and displayed tab width independent without changing source or history', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const before = first.session?.snapshot;
    expect(stateFor(first).facet(indentUnit)).toBe('  ');
    expect(stateFor(first).facet(EditorState.tabSize)).toBe(2);
    first.indentStyle = 'tabs';
    first.indentSize = 4;
    first.tabSize = 8;
    first.bracketMatching = false;
    first.closeBrackets = false;
    await first.updateComplete;
    expect(stateFor(first).facet(indentUnit)).toBe('\t');
    expect(stateFor(first).facet(EditorState.tabSize)).toBe(8);
    expect(stateFor(second).facet(indentUnit)).toBe('  ');
    expect(stateFor(second).facet(EditorState.tabSize)).toBe(2);
    expect(first.session?.snapshot).toBe(before);
    expect(first.isCommandAvailable('--undo')).toBe(false);
    expect(first.completionReady).toBe(false);
  });

  it('falls back for zero indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = 0;
    setup.first.indentSize = 0;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('falls back for negative indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = -1;
    setup.first.indentSize = -1;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('falls back for fractional indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = 1.5;
    setup.first.indentSize = 1.5;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('falls back for oversized indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = 17;
    setup.first.indentSize = 17;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('falls back for NaN indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = Number.NaN;
    setup.first.indentSize = Number.NaN;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('falls back for infinite indentation and tab widths', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    setup.first.tabSize = Number.POSITIVE_INFINITY;
    setup.first.indentSize = Number.POSITIVE_INFINITY;
    await setup.first.updateComplete;
    expect(stateFor(setup.first).facet(indentUnit)).toBe('  ');
    expect(stateFor(setup.first).facet(EditorState.tabSize)).toBe(2);
  });

  it('indents multiple selected lines in one shared undo step and respects readonly', async () => {
    const setup = await editorFixture();
    fixture = setup.fixture;
    const { first, second } = setup;
    const original = first.getSelectionContext()!.snapshot.text;
    setDocumentText(first, 'alpha\nbeta');
    first.indentSize = 4;
    await first.updateComplete;
    first.setSelections([{ anchor: 0, head: first.getSelectionContext()!.snapshot.text.length }]);
    expect(first.executeCommand('--indent')).toBe(true);
    expect(first.getSelectionContext()!.snapshot.text).toBe('    alpha\n    beta');
    expect(second.getSelectionContext()!.snapshot.text).toBe(first.getSelectionContext()!.snapshot.text);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.getSelectionContext()!.snapshot.text).toBe('alpha\nbeta');
    first.readOnly = true;
    await first.updateComplete;
    expect(first.executeCommand('--indent')).toBe(false);
    expect(first.executeCommand('--outdent')).toBe(false);
    expect(second.executeCommand('--undo')).toBe(true);
    expect(first.getSelectionContext()!.snapshot.text).toBe(original);
  });
});
