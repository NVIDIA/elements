// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { EditorState, Transaction } from '@codemirror/state';
import { synchronizationAnnotations, synchronizedTransaction } from './codemirror-session.js';
describe('private session transaction bridge', () => {
  it('marks mirrors without replaying local input or recording another history event', () => {
    const transaction = EditorState.create().update({ annotations: synchronizationAnnotations() });
    expect(transaction.annotation(synchronizedTransaction)).toBe(true);
    expect(transaction.annotation(Transaction.addToHistory)).toBe(false);
    expect(transaction.annotation(Transaction.userEvent)).toBeUndefined();
  });
});
