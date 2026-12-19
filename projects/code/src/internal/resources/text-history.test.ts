// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextSession } from './text-session.js';
import type { TextApplyResult } from './types.js';

describe('shared text history', () => {
  afterEach(() => vi.restoreAllMocks());

  it('groups a gesture, separates view origins, and restores text through incremental edits', () => {
    const session = new TextSession({ uri: 'file:///a', text: 'value = 1;' });
    const writer = session.writer;
    const history = session.history;
    if (!writer || !history) throw new Error('Missing editing capabilities');
    for (const [origin, insert] of [
      ['a', '2'],
      ['a', '3'],
      ['b', '4']
    ]) {
      writer.apply({
        id: insert!,
        origin: origin!,
        historyGroup: 'gesture',
        expectedRevision: session.snapshot.revision,
        edits: [{ from: 8, to: 9, insert: insert! }]
      });
    }
    expect(history.canUndo).toBe(true);
    history.undo('b');
    expect(session.snapshot.text).toBe('value = 3;');
    const undo = history.undo('a');
    expect(session.snapshot.text).toBe('value = 1;');
    if (undo.kind !== 'applied') throw new Error('Expected undo');
    expect(undo.change.edits).toEqual([{ from: 8, to: 9, insert: '1' }]);
    expect(history.canUndo).toBe(false);
    history.redo('b');
    expect(session.snapshot.text).toBe('value = 3;');
    expect(history.canRedo).toBe(true);
  });

  it('clears redo after a new edit and never records rejected writes', () => {
    const session = new TextSession({ uri: 'file:///a', text: '' });
    const write = (text: string) =>
      session.writer?.apply({
        id: text,
        origin: 'a',
        expectedRevision: session.snapshot.revision,
        edits: [{ from: 0, to: session.snapshot.text.length, insert: text }]
      });
    expect(session.history?.undo('a').kind).toBe('unchanged');
    write('first');
    session.history?.undo('a');
    write('second');
    expect(session.history?.canRedo).toBe(false);
    expect(session.history?.redo('a').kind).toBe('unchanged');
    session.close();
    expect(session.history?.undo('a')).toEqual({ kind: 'rejected', reason: 'closed' });
  });

  it('rejects Undo during change notifications without discarding the accepted edit', () => {
    const session = new TextSession({ uri: 'file:///a', text: 'initial' });
    let notificationUndo: TextApplyResult | undefined;
    const stop = session.subscribe(update => {
      if (update.kind === 'change') notificationUndo = session.history?.undo('a');
    });

    const edit = session.writer?.apply({
      id: 'edit',
      origin: 'a',
      expectedRevision: session.snapshot.revision,
      edits: [{ from: 0, to: 7, insert: 'updated' }]
    });
    expect(edit?.kind).toBe('applied');
    expect(notificationUndo).toEqual({ kind: 'rejected', reason: 'notifying' });
    expect(session.snapshot.text).toBe('updated');
    stop();
    expect(session.history?.undo('a').kind).toBe('applied');
    expect(session.snapshot.text).toBe('initial');
    session.close();
  });

  it('uses gesture identifiers as hints within the native grouping delay', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const session = new TextSession({ uri: 'file:///a', text: 'abc' });
    session.writer?.apply({
      id: 'first',
      origin: 'view',
      historyGroup: 'gesture',
      expectedRevision: session.snapshot.revision,
      edits: [{ from: 0, to: 0, insert: 'X' }]
    });
    now.mockReturnValue(2000);
    session.writer?.apply({
      id: 'second',
      origin: 'view',
      historyGroup: 'gesture',
      expectedRevision: session.snapshot.revision,
      edits: [{ from: 4, to: 4, insert: 'Y' }]
    });
    session.history?.undo('view');
    expect(session.snapshot.text).toBe('Xabc');
    session.history?.undo('view');
    expect(session.snapshot.text).toBe('abc');
  });

  it('maps local undo and redo through excluded remote edits', () => {
    const session = new TextSession({ uri: 'file:///a', text: 'abc' });
    session.writer?.apply({
      id: 'local',
      origin: 'local',
      expectedRevision: session.snapshot.revision,
      edits: [{ from: 1, to: 1, insert: 'X' }]
    });
    session.writer?.apply({
      id: 'remote',
      origin: 'remote',
      expectedRevision: session.snapshot.revision,
      addToHistory: false,
      edits: [{ from: 0, to: 0, insert: 'R' }]
    });
    session.history?.undo('local');
    expect(session.snapshot.text).toBe('Rabc');
    expect(session.history?.canUndo).toBe(false);
    session.history?.redo('local');
    expect(session.snapshot.text).toBe('RaXbc');
  });

  it('maps existing redo through excluded edits without discarding redo', () => {
    const session = new TextSession({ uri: 'file:///a', text: 'abc' });
    session.writer?.apply({
      id: 'local',
      origin: 'local',
      expectedRevision: session.snapshot.revision,
      edits: [{ from: 1, to: 1, insert: 'X' }]
    });
    session.history?.undo('local');
    session.writer?.apply({
      id: 'remote',
      origin: 'remote',
      expectedRevision: session.snapshot.revision,
      addToHistory: false,
      edits: [{ from: 0, to: 0, insert: 'R' }]
    });
    expect(session.history?.canRedo).toBe(true);
    session.history?.redo('local');
    expect(session.snapshot.text).toBe('RaXbc');
  });
});
