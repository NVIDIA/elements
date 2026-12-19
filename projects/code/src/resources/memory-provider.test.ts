// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { MemoryCodeProvider } from './memory-provider.js';
describe('in-memory working authority', () => {
  it('retains headless text and shared history across independent acquisitions', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///a', text: 'a' }]);
    const first = await provider.openText('file:///./a');
    first.session.writer!.apply({
      id: 'edit',
      origin: 'headless',
      expectedRevision: first.session.snapshot.revision,
      edits: [{ from: 1, to: 1, insert: 'b' }]
    });
    first.release();
    first.release();
    const second = await provider.openText('file:///a');
    expect(second.session).toBe(first.session);
    expect(second.session.snapshot.text).toBe('ab');
    second.session.history!.undo('headless');
    expect(second.session.snapshot.text).toBe('a');
    provider.dispose();
    provider.dispose();
    await expect(provider.openText('file:///a')).rejects.toThrow();
    expect(() => provider.createText({ uri: 'file:///b', text: '' })).toThrow();
  });
  it('requires explicit creation and separates equal URIs in different authorities', async () => {
    const first = new MemoryCodeProvider([{ uri: 'file:///a', text: 'first' }]);
    const second = new MemoryCodeProvider([{ uri: 'file:///a', text: 'second' }]);
    expect((await first.openText('file:///a')).session).not.toBe((await second.openText('file:///a')).session);
    await expect(first.openText('file:///missing')).rejects.toThrow();
    expect(() => first.createText({ uri: 'file:///a', text: 'replace' })).toThrow();
    const abort = new AbortController();
    abort.abort();
    await expect(first.openText('file:///a', { signal: abort.signal })).rejects.toThrow();
    first.dispose();
    second.dispose();
  });
  it('shares pending initialization while cancellation remains local to an acquisition', async () => {
    const provider = new MemoryCodeProvider([{ uri: 'file:///a', text: 'a' }]);
    const abort = new AbortController();
    const canceled = provider.openText('file:///a', { signal: abort.signal });
    const live = provider.openText('file:///a');
    abort.abort();
    await expect(canceled).rejects.toThrow();
    expect((await live).session.snapshot.text).toBe('a');
    provider.dispose();
    const closing = new MemoryCodeProvider([{ uri: 'file:///a', text: 'a' }]);
    const pending = closing.openText('file:///a');
    closing.dispose();
    await expect(pending).rejects.toThrow();
  });
});
