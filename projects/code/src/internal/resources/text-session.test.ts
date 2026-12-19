// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Text } from '@codemirror/state';
import { TextSession } from './text-session.js';
import type { TextApplyResult, TextEdit, TextSessionUpdate } from './types.js';

function apply(session: TextSession, edits: readonly TextEdit[]): TextApplyResult {
  if (!session.writer) throw new Error('Missing writer');
  return session.writer.apply({
    id: 'edit',
    origin: 'view-a',
    expectedRevision: session.snapshot.revision,
    edits
  });
}

describe('text session', () => {
  afterEach(() => vi.restoreAllMocks());

  it('materializes immutable revision text only on demand', () => {
    const session = new TextSession({ uri: 'file:///large.ts', text: 'const value = 1;\r\n'.repeat(200) });
    const materialize = vi.spyOn(Text.prototype, 'toString');
    const revisions = [session.snapshot];
    session.subscribe(() => revisions.push(session.snapshot));
    apply(session, [{ from: 0, to: 0, insert: '// first\n' }]);
    const first = session.snapshot;
    apply(session, [{ from: 0, to: 0, insert: '// second\n' }]);
    const second = session.snapshot;
    session.history?.undo('peer');
    session.history?.redo('peer');
    expect(revisions.every(snapshot => snapshot.length > 1000)).toBe(true);
    expect(
      materialize.mock.contexts.filter(document => document instanceof Text && document.length > 1000)
    ).toHaveLength(0);
    const firstText = first.text;
    expect(firstText).toBe('// first\n' + revisions[0]!.text);
    expect(first.text).toBe(firstText);
    expect(second.text).toBe('// second\n' + first.text);
    expect(
      materialize.mock.contexts.filter(document => document instanceof Text && document.length > 1000)
    ).toHaveLength(2);
    session.close();
    expect(second.text).toBe('// second\n' + first.text);
  });

  it('applies an atomic batch in the original UTF-16 coordinates', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'A😀B\r\nC' });
    const before = session.snapshot;
    const result = apply(session, [
      { from: 1, to: 3, insert: 'emoji' },
      { from: 6, to: 7, insert: 'end' }
    ]);

    expect(result.kind).toBe('applied');
    expect(session.snapshot.text).toBe('AemojiB\r\nend');
    expect(before.text).toBe('A😀B\r\nC');
    expect(session.snapshot.revision).not.toBe(before.revision);
    expect(Object.isFrozen(session.snapshot)).toBe(true);
  });

  it('rejects stale writes without changing text or publishing an update', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const revision = session.snapshot.revision;
    const listener = vi.fn();
    session.subscribe(listener);
    apply(session, [{ from: 5, to: 5, insert: '!' }]);

    expect(session.writer?.apply({ id: 'stale', origin: 'view-b', expectedRevision: revision, edits: [] })).toEqual({
      kind: 'conflict',
      current: session.snapshot
    });
    expect(session.snapshot.text).toBe('hello!');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('rejects a negative edit start without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: -1, to: 0, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects an edit beyond the document without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: 0, to: 9, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects a reversed edit range without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: 2, to: 1, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects a fractional edit start without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: 0.5, to: 1, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects a NaN edit start without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: NaN, to: 1, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects an infinite edit end without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: 0, to: Infinity, insert: '' }])).toEqual({
      kind: 'rejected',
      reason: 'invalid-edits'
    });
    expect(session.snapshot).toBe(before);
  });

  it('rejects a fractional edit end without changing the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(apply(session, [{ from: 0, to: 1.5, insert: '' }])).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects unsorted edits atomically', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(
      apply(session, [
        { from: 2, to: 3, insert: '' },
        { from: 1, to: 2, insert: '' }
      ])
    ).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects overlapping edits atomically', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(
      apply(session, [
        { from: 0, to: 2, insert: '' },
        { from: 1, to: 3, insert: '' }
      ])
    ).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('rejects insertions with equal starts atomically', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    expect(
      apply(session, [
        { from: 1, to: 1, insert: 'a' },
        { from: 1, to: 1, insert: 'b' }
      ])
    ).toEqual({ kind: 'rejected', reason: 'invalid-edits' });
    expect(session.snapshot).toBe(before);
  });

  it('accepts adjacent ranges and insertions at replacement boundaries', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'abcd' });
    apply(session, [
      { from: 0, to: 1, insert: 'A' },
      { from: 1, to: 2, insert: 'B' },
      { from: 2, to: 2, insert: '!' }
    ]);
    expect(session.snapshot.text).toBe('AB!cd');
  });

  it('keeps revisions and notifications unchanged for edits with no effect', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const before = session.snapshot;
    const listener = vi.fn();
    session.subscribe(listener);
    expect(apply(session, [])).toEqual({ kind: 'unchanged', revision: before.revision });
    expect(apply(session, [{ from: 0, to: 5, insert: 'hello' }]).kind).toBe('unchanged');
    expect(session.snapshot).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('publishes accepted immutable edits to every subscriber after updating the snapshot', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const observed: { update: TextSessionUpdate; text: string }[] = [];
    const second = vi.fn();
    session.subscribe(update => observed.push({ update, text: session.snapshot.text }));
    session.subscribe(second);
    const edit = { from: 0, to: 5, insert: 'goodbye' };
    const result = apply(session, [edit]);
    edit.insert = 'changed';

    expect(observed.map(entry => entry.text)).toEqual(['hello', 'goodbye']);
    expect(second.mock.calls.map(([update]) => update)).toEqual(observed.map(entry => entry.update));
    if (result.kind !== 'applied') throw new Error('Expected an accepted edit');
    expect(result.change.edits).toEqual([{ from: 0, to: 5, insert: 'goodbye' }]);
    expect(Object.isFrozen(result.change.edits[0])).toBe(true);
    expect(Object.isFrozen(result.change.edits)).toBe(true);
    expect(Object.isFrozen(result.change)).toBe(true);
  });

  it('rejects writes from both initial and change notifications', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: '' });
    const results: TextApplyResult[] = [];
    session.subscribe(() => results.push(apply(session, [{ from: 0, to: 0, insert: 'recursive' }])));
    apply(session, [{ from: 0, to: 0, insert: 'accepted' }]);
    expect(results).toEqual([
      { kind: 'rejected', reason: 'notifying' },
      { kind: 'rejected', reason: 'notifying' }
    ]);
    expect(session.snapshot.text).toBe('accepted');
  });

  it('starts subscriptions added during delivery at the current snapshot without duplicate changes', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: '' });
    const later = vi.fn();
    session.subscribe(update => {
      if (update.kind === 'change') session.subscribe(later);
    });
    apply(session, [{ from: 0, to: 0, insert: 'a' }]);
    expect(later).toHaveBeenCalledExactlyOnceWith({ kind: 'reset', snapshot: session.snapshot });
  });

  it('disposes duplicate listener registrations independently', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: '' });
    const listener = vi.fn();
    const dispose = session.subscribe(listener);
    session.subscribe(listener);
    dispose();
    dispose();
    apply(session, [{ from: 0, to: 0, insert: 'a' }]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('honors disposal of a later subscription during delivery', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: '' });
    let dispose = () => {};
    session.subscribe(update => {
      if (update.kind === 'change') dispose();
    });
    const later = vi.fn();
    dispose = session.subscribe(later);
    apply(session, [{ from: 0, to: 0, insert: 'a' }]);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('reports listener failures without interrupting delivery or future writes', () => {
    const queued = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(() => {});
    const session = new TextSession({ uri: 'file:///main.ts', text: '' });
    const error = new Error('Consumer failure');
    session.subscribe(() => {
      throw error;
    });
    const healthy = vi.fn();
    session.subscribe(healthy);
    expect(apply(session, [{ from: 0, to: 0, insert: 'a' }]).kind).toBe('applied');
    expect(apply(session, [{ from: 1, to: 1, insert: 'b' }]).kind).toBe('applied');
    expect(healthy).toHaveBeenCalledTimes(3);
    expect(queued).toHaveBeenCalledTimes(3);
    for (const [report] of queued.mock.calls) expect(report).toThrow(error);
  });

  it('exposes no writer for a read-only resource', () => {
    const session = new TextSession({ uri: 'git:///HEAD/main.ts', text: 'hello', readonly: true });
    expect(session.writer).toBeUndefined();
    expect(session.snapshot.text).toBe('hello');
  });

  it('closes once and rejects stale handles', () => {
    const session = new TextSession({ uri: 'file:///main.ts', text: 'hello' });
    const listener = vi.fn();
    session.subscribe(listener);
    session.close();
    session.close();
    expect(listener.mock.calls.map(([update]) => update.kind)).toEqual(['reset', 'closed']);
    expect(apply(session, [])).toEqual({ kind: 'rejected', reason: 'closed' });
    expect(() => session.subscribe(vi.fn())).toThrow(DOMException);
  });
});
