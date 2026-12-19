// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Text } from '@codemirror/state';
import { Annotation, EditorState, Transaction, type AnnotationType, type EditorSelection } from '@codemirror/state';
import { history, isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { codeMirrorSessions, sessionTransactions } from './codemirror-session.js';
import type {
  CodeTextSession,
  CodeTextHistory,
  TextApplyResult,
  TextChange,
  TextEdit,
  TextEditRequest,
  TextSessionUpdate,
  TextSnapshot,
  TextWriter
} from './types.js';

type Subscription = { readonly listener: (update: TextSessionUpdate) => void };
const joinHistoryGroup = Annotation.define<boolean>();

/** Local working text and native CodeMirror history shared by independently mounted views. */
export class TextSession implements CodeTextSession {
  readonly writer?: TextWriter;
  readonly history?: CodeTextHistory;

  #snapshot: TextSnapshot;
  #state: EditorState;
  #subscriptions = new Set<Subscription>();
  #notifying = false;
  #closed = false;
  #lastOrigin?: string;
  #lastGroup?: string;

  constructor(options: { readonly uri: string; readonly text: string; readonly readonly?: boolean }) {
    const { uri, text } = options;
    this.#state = EditorState.create({
      doc: options.text,
      extensions: [
        EditorState.lineSeparator.of('\n'),
        EditorState.allowMultipleSelections.of(true),
        history({
          joinToEvent: (transaction, adjacent) => transaction.annotation(joinHistoryGroup) === true || adjacent
        })
      ]
    });
    this.#snapshot = textSnapshot(this.#state.doc, { uri, revision: crypto.randomUUID() }, text);
    if (!options.readonly) {
      this.writer = Object.freeze({ apply: (request: TextEditRequest) => this.#apply(request) });
      const canUndo = () => !this.#closed && undoDepth(this.#state) > 0;
      const canRedo = () => !this.#closed && redoDepth(this.#state) > 0;
      this.history = Object.freeze({
        get canUndo() {
          return canUndo();
        },
        get canRedo() {
          return canRedo();
        },
        undo: (origin: string) => this.#travel('undo', origin),
        redo: (origin: string) => this.#travel('redo', origin)
      });
      codeMirrorSessions.set(this, {
        apply: (transaction, origin, expectedRevision) =>
          this.#apply(
            {
              id: crypto.randomUUID(),
              origin,
              expectedRevision,
              edits: editsFromTransaction(transaction)
            },
            transaction
          ),
        select: selection => this.#select(selection)
      });
    }
  }

  get snapshot(): TextSnapshot {
    return this.#snapshot;
  }

  subscribe(listener: (update: TextSessionUpdate) => void): () => void {
    if (this.#closed) throw new DOMException('The text session is closed.', 'InvalidStateError');
    const subscription = { listener };
    this.#subscriptions.add(subscription);
    this.#deliver(subscription, Object.freeze({ kind: 'reset', snapshot: this.#snapshot }));
    return () => this.#subscriptions.delete(subscription);
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    codeMirrorSessions.delete(this);
    // Release native history even when a stale consumer retains the closed session.
    this.#state = EditorState.create({ doc: this.#state.doc });
    this.#notify(Object.freeze({ kind: 'closed' }));
    this.#subscriptions.clear();
  }

  #apply(request: TextEditRequest, source?: Transaction): TextApplyResult {
    const rejection = this.#rejection();
    if (rejection) return rejection;
    const snapshot = this.#snapshot;
    if (request.expectedRevision !== snapshot.revision) return { kind: 'conflict', current: snapshot };
    if (!validEdits(request.edits, snapshot.length)) return { kind: 'rejected', reason: 'invalid-edits' };
    if (source && !source.startState.doc.eq(this.#state.doc)) return { kind: 'conflict', current: snapshot };

    if (source) this.#select(source.startState.selection);
    const transaction = this.#state.update({
      changes: request.edits,
      selection: source?.newSelection,
      annotations: this.#historyAnnotations(request, source),
      filter: false
    });
    if (transaction.newDoc.eq(this.#state.doc)) return this.#unchanged(source, transaction);
    if (transaction.annotation(Transaction.addToHistory) !== false) {
      this.#lastOrigin = request.origin;
      this.#lastGroup = request.historyGroup;
    }
    return this.#commit(request, transaction);
  }

  #unchanged(source: Transaction | undefined, transaction: Transaction): TextApplyResult {
    // Pointer/keyboard selection transactions inform native history grouping without editing the resource.
    if (source?.selection && !source.docChanged) this.#state = transaction.state;
    return { kind: 'unchanged', revision: this.#snapshot.revision };
  }

  #historyAnnotations(request: TextEditRequest, source?: Transaction): Annotation<unknown>[] {
    const joiningGroup = Boolean(
      request.historyGroup && request.historyGroup === this.#lastGroup && request.origin === this.#lastOrigin
    );
    const annotations: Annotation<unknown>[] = source
      ? [
          ...copyAnnotation(source, Transaction.userEvent),
          ...copyAnnotation(source, Transaction.time),
          ...copyAnnotation(source, Transaction.addToHistory)
        ]
      : [];
    if (joiningGroup) annotations.push(joinHistoryGroup.of(true));
    if (!source && request.addToHistory !== undefined) {
      annotations.push(Transaction.addToHistory.of(request.addToHistory));
    }
    const isolation = this.#isolation(request, source, joiningGroup);
    if (isolation) annotations.push(isolateHistory.of(isolation));
    return annotations;
  }

  #isolation(request: TextEditRequest, source: Transaction | undefined, joiningGroup: boolean) {
    const isolation = source?.annotation(isolateHistory);
    if ((source?.annotation(Transaction.addToHistory) ?? request.addToHistory) === false) return isolation;
    if (!source && !request.historyGroup) return 'full';
    if (this.#startsGroup(request, source, joiningGroup)) {
      return isolation === 'after' || isolation === 'full' ? 'full' : 'before';
    }
    return isolation;
  }

  #startsGroup(request: TextEditRequest, source: Transaction | undefined, joiningGroup: boolean) {
    return (
      (!source && !joiningGroup) || request.origin !== this.#lastOrigin || Boolean(this.#lastGroup && !joiningGroup)
    );
  }

  #select(selection: EditorSelection): void {
    if (this.#closed || this.#notifying || this.#state.selection.eq(selection)) return;
    this.#state = this.#state.update({
      selection,
      annotations: Transaction.addToHistory.of(false),
      filter: false
    }).state;
  }

  #commit(request: { readonly id: string; readonly origin: string }, transaction: Transaction): TextApplyResult {
    const snapshot = this.#snapshot;
    // Apply native undo transactions verbatim: recreating them loses CM's history bookkeeping.
    this.#state = transaction.state;
    const revision = crypto.randomUUID();
    const edits = Object.freeze(editsFromTransaction(transaction).map(edit => Object.freeze(edit)));
    const change: TextChange = Object.freeze({
      id: request.id,
      before: snapshot.revision,
      after: revision,
      edits,
      origin: request.origin
    });
    this.#snapshot = textSnapshot(this.#state.doc, { uri: snapshot.uri, revision });
    sessionTransactions.set(change, transaction);
    try {
      this.#notify(Object.freeze({ kind: 'change', change }));
    } finally {
      // Public change logs must not keep prior canonical states through this synchronous bridge.
      sessionTransactions.delete(change);
    }
    return { kind: 'applied', change };
  }

  #rejection(): TextApplyResult | undefined {
    if (this.#closed) return { kind: 'rejected', reason: 'closed' };
    if (this.#notifying) return { kind: 'rejected', reason: 'notifying' };
    return undefined;
  }

  #travel(direction: 'undo' | 'redo', origin: string): TextApplyResult {
    const rejection = this.#rejection();
    if (rejection) return rejection;
    let result: TextApplyResult = { kind: 'unchanged', revision: this.#snapshot.revision };
    const command = direction === 'undo' ? undo : redo;
    command({
      state: this.#state,
      dispatch: transaction => {
        result = this.#commit({ id: crypto.randomUUID(), origin }, transaction);
      }
    });
    this.#lastOrigin = undefined;
    this.#lastGroup = undefined;
    return result;
  }

  #notify(update: TextSessionUpdate): void {
    for (const subscription of [...this.#subscriptions]) {
      if (this.#subscriptions.has(subscription)) this.#deliver(subscription, update);
    }
  }

  #deliver(subscription: Subscription, update: TextSessionUpdate): void {
    this.#observe(() => subscription.listener(update));
  }

  #observe(callback: () => void): void {
    const notifying = this.#notifying;
    this.#notifying = true;
    try {
      callback();
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    } finally {
      this.#notifying = notifying;
    }
  }
}

function textSnapshot(
  document: Text,
  metadata: { readonly uri: string; readonly revision: string },
  initial?: string
): TextSnapshot {
  let text = initial;
  let pending = initial === undefined ? document : undefined;
  return Object.freeze({
    uri: metadata.uri,
    revision: metadata.revision,
    length: document.length,
    get text() {
      if (pending) {
        text = pending.toString();
        pending = undefined;
      }
      return text ?? '';
    }
  });
}

function copyAnnotation<Value>(source: Transaction, type: AnnotationType<Value>): Annotation<Value>[] {
  const value = source.annotation(type);
  return value === undefined ? [] : [type.of(value)];
}

function editsFromTransaction(transaction: Transaction): TextEdit[] {
  const edits: TextEdit[] = [];
  // eslint-disable-next-line max-params -- CodeMirror supplies inserted text as its fifth callback argument.
  transaction.changes.iterChanges((from, to, _fromB, _toB, insert) =>
    edits.push({ from, to, insert: insert.toString() })
  );
  return edits;
}

function validEdits(edits: readonly TextEdit[], length: number): boolean {
  let previous: TextEdit | undefined;
  for (const edit of edits) {
    if (!validEdit(edit, length) || (previous && (edit.from < previous.to || edit.from === previous.from)))
      return false;
    previous = edit;
  }

  return true;
}

function validEdit(edit: TextEdit, length: number): boolean {
  return (
    Number.isSafeInteger(edit.from) &&
    Number.isSafeInteger(edit.to) &&
    edit.from >= 0 &&
    edit.to >= edit.from &&
    edit.to <= length &&
    typeof edit.insert === 'string'
  );
}
