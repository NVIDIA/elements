// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { synchronizationAnnotations } from '../resources/codemirror-session.js';
import type { CodeTextSession } from '../resources/types.js';

export interface RetainedViewState {
  readonly state: EditorState;
  readonly scroll?: ReturnType<EditorView['scrollSnapshot']>;
}

interface CachedViewState {
  value: RetainedViewState;
  revision: string;
  stop?: () => void;
}

const views = new WeakMap<HTMLElement, Map<CodeTextSession, CachedViewState>>();

/** Retains one view's native state while its connected host displays another resource. */
export function storeViewState(host: HTMLElement, session: CodeTextSession, value: RetainedViewState): void {
  let entries = views.get(host);
  if (!entries) views.set(host, (entries = new Map()));
  entries.get(session)?.stop?.();
  const entry: CachedViewState = {
    value,
    revision: session.snapshot.revision
  };
  entries.set(session, entry);
  const invalidate = () => {
    entries.delete(session);
    entry.stop?.();
  };
  let stop: () => void;
  try {
    stop = session.subscribe(update => {
      if (update.kind === 'closed') {
        invalidate();
        return;
      }
      if (update.kind === 'reset') {
        if (update.snapshot.revision !== entry.revision) invalidate();
        return;
      }
      if (update.change.before !== entry.revision) {
        invalidate();
        return;
      }
      const transaction = entry.value.state.update({
        changes: update.change.edits,
        filter: false,
        annotations: synchronizationAnnotations()
      });
      entry.value = {
        ...entry.value,
        state: transaction.state,
        scroll: entry.value.scroll?.map(transaction.changes)
      };
      entry.revision = update.change.after;
    });
  } catch {
    // Retention is optional. An earlier synchronous listener can close the
    // session before this presentation ends.
    invalidate();
    return;
  }
  if (entries.get(session) === entry) entry.stop = stop;
  else stop();
}

/** Transfers retained state back to an active engine and stops background mapping. */
export function takeViewState(host: HTMLElement, session: CodeTextSession): RetainedViewState | undefined {
  const entries = views.get(host);
  const entry = entries?.get(session);
  if (!entry) return;
  entries?.delete(session);
  entry.stop?.();
  return entry.revision === session.snapshot.revision ? entry.value : undefined;
}

/** Releases all cached states and subscriptions when the editor host disconnects. */
export function clearViewStates(host: HTMLElement): void {
  const entries = views.get(host);
  views.delete(host);
  for (const entry of entries?.values() ?? []) entry.stop?.();
}
