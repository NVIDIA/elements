// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Annotation, type EditorSelection, Transaction } from '@codemirror/state';
import type { CodeTextSession, TextApplyResult, TextChange, TextRevision } from './types.js';

/** Identifies accepted session changes mirrored into an independently configured view. */
export const synchronizedTransaction = Annotation.define<boolean>();

export interface CodeMirrorSession {
  apply(transaction: Transaction, origin: string, expectedRevision: TextRevision): TextApplyResult;
  select(selection: EditorSelection): void;
}

/** Private interoperability for the built-in session; structural providers remain independent. */
export const codeMirrorSessions = new WeakMap<CodeTextSession, CodeMirrorSession>();
export const sessionTransactions = new WeakMap<TextChange, Transaction>();

/** Mirrors accepted text without replaying another view's local input or recording a second history. */
export function synchronizationAnnotations(): readonly Annotation<unknown>[] {
  return [synchronizedTransaction.of(true), Transaction.addToHistory.of(false)];
}
