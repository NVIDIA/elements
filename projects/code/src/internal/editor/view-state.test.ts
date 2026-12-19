// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EditorState, StateField, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it, vi } from 'vitest';
import { TextSession } from '../resources/text-session.js';
import type { CodeTextSession, TextSessionUpdate, TextSnapshot } from '../resources/types.js';
import { codeMirrorSessions, sessionTransactions, synchronizedTransaction } from '../resources/codemirror-session.js';
import { clearViewStates, storeViewState, takeViewState } from './view-state.js';

describe('retained editor view state', () => {
  it("maps cached state without replaying the other pane's local input metadata", () => {
    const host = document.createElement('div');
    const session = new TextSession({ uri: 'file:///a', text: 'abc' });
    const metadata = StateField.define<{
      event: string | undefined;
      synchronized: boolean;
      addToHistory: boolean;
    }>({
      create: () => ({ event: 'initial', synchronized: false, addToHistory: true }),
      update: (value, transaction) =>
        transaction.docChanged
          ? {
              event: transaction.annotation(Transaction.userEvent),
              synchronized: transaction.annotation(synchronizedTransaction) === true,
              addToHistory: transaction.annotation(Transaction.addToHistory) !== false
            }
          : value
    });
    storeViewState(host, session, {
      state: EditorState.create({ doc: 'abc', extensions: metadata })
    });
    const original = EditorState.create({ doc: 'abc' }).update({
      changes: { from: 3, insert: '!' },
      userEvent: 'input.type',
      annotations: Transaction.time.of(123)
    });
    let canonical: Transaction | undefined;
    session.subscribe(update => {
      if (update.kind === 'change') canonical = sessionTransactions.get(update.change);
    });
    const result = codeMirrorSessions.get(session)?.apply(original, 'active-pane', session.snapshot.revision);
    expect(result?.kind).toBe('applied');
    const retained = takeViewState(host, session);
    expect(retained?.state.doc.toString()).toBe('abc!');
    expect(retained?.state.field(metadata)).toEqual({ event: undefined, synchronized: true, addToHistory: false });
    expect(original.annotation(Transaction.userEvent)).toBe('input.type');
    expect(original.annotation(Transaction.time)).toBe(123);
    expect(canonical?.annotation(Transaction.userEvent)).toBe('input.type');
    expect(canonical?.annotation(Transaction.time)).toBe(123);
    expect(session.history?.canUndo).toBe(true);
    session.history?.undo('active-pane');
    expect(session.snapshot.text).toBe('abc');
    session.close();
  });

  it('maps independent selections and extension state through intervening noncontiguous edits', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const session = new TextSession({ uri: 'file:///a', text: 'abcdef' });
    const synchronization = StateField.define({
      create: () => false,
      update: (value, transaction) => value || transaction.annotation(synchronizedTransaction) === true
    });
    const state = EditorState.create({
      doc: session.snapshot.text,
      selection: { anchor: 2, head: 4 },
      extensions: [synchronization, EditorState.transactionFilter.of(() => [])]
    });
    const view = new EditorView({ state });
    const scroll = view.scrollSnapshot();
    view.destroy();
    storeViewState(first, session, { state, scroll });
    storeViewState(second, session, {
      state: EditorState.create({ doc: 'abcdef', selection: { anchor: 5 } })
    });
    session.writer?.apply({
      id: 'change',
      origin: 'other-view',
      expectedRevision: session.snapshot.revision,
      edits: [
        { from: 0, to: 0, insert: '++' },
        { from: 5, to: 6, insert: '' }
      ]
    });
    const retained = takeViewState(first, session);
    expect(retained?.state.doc.toString()).toBe('++abcde');
    expect(retained?.state.selection.main.from).toBe(4);
    expect(retained?.state.selection.main.to).toBe(6);
    expect(retained?.state.field(synchronization)).toBe(true);
    expect(retained?.scroll).toEqual(
      scroll.map(
        state.changes([
          { from: 0, insert: '++' },
          { from: 5, to: 6 }
        ])
      )
    );
    expect(takeViewState(first, session)).toBeUndefined();
    const other = takeViewState(second, session);
    expect(other?.state.selection.main.anchor).toBe(7);
    session.close();
  });

  it('keys retained state by session identity rather than URI', () => {
    const host = document.createElement('div');
    const original = new TextSession({ uri: 'file:///a', text: 'original' });
    const replacement = new TextSession({ uri: 'file:///a', text: 'replacement' });
    storeViewState(host, original, { state: EditorState.create({ doc: 'original' }) });
    expect(takeViewState(host, replacement)).toBeUndefined();
    expect(takeViewState(host, original)?.state.doc.toString()).toBe('original');
    original.close();
    replacement.close();
  });

  it('unsubscribes replaced, restored, reset, closed, and disconnected cache entries', () => {
    const host = document.createElement('div');
    let snapshot: TextSnapshot = { uri: 'file:///a', length: 3, text: 'abc', revision: 'v1' };
    const listeners = new Set<(update: TextSessionUpdate) => void>();
    const stop = vi.fn();
    const session: CodeTextSession = {
      get snapshot() {
        return snapshot;
      },
      subscribe(listener) {
        listeners.add(listener);
        listener({ kind: 'reset', snapshot });
        return () => {
          listeners.delete(listener);
          stop();
        };
      }
    };
    const store = () => storeViewState(host, session, { state: EditorState.create({ doc: snapshot.text }) });
    store();
    store();
    expect(stop).toHaveBeenCalledTimes(1);
    takeViewState(host, session);
    expect(stop).toHaveBeenCalledTimes(2);
    store();
    snapshot = { ...snapshot, revision: 'v2' };
    for (const listener of [...listeners]) listener({ kind: 'reset', snapshot });
    expect(takeViewState(host, session)).toBeUndefined();
    expect(listeners.size).toBe(0);
    store();
    for (const listener of [...listeners]) listener({ kind: 'closed' });
    expect(takeViewState(host, session)).toBeUndefined();
    expect(listeners.size).toBe(0);
    store();
    clearViewStates(host);
    expect(takeViewState(host, session)).toBeUndefined();
    expect(listeners.size).toBe(0);
    expect(stop).toHaveBeenCalledTimes(5);
  });
});
