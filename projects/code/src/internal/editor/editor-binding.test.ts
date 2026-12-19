// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';
import { EditorBinding } from './editor-binding.js';
import { TextSession } from '../resources/text-session.js';
import type { TextLease } from '../../resources/types.js';

describe('per-attempt editing document ownership', () => {
  it('releases a late acquisition even when its provider ignores cancellation', async () => {
    let resolve!: (lease: TextLease) => void;
    const pending = new Promise<TextLease>(done => {
      resolve = done;
    });
    const attach = vi.fn();
    const release = vi.fn();
    const failed = vi.fn();
    const binding = new EditorBinding({
      provider: { resolveUri: uri => uri, openText: () => pending },
      uri: 'memory:/late',
      current: () => true,
      attach,
      changed() {},
      failed
    });
    binding.start();
    binding.close();
    resolve({ session: new TextSession({ uri: 'memory:/late', text: '' }), release });
    await expect.poll(() => release.mock.calls.length).toBe(1);
    expect(attach).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
    await expect(binding.completion).rejects.toThrow();
  });
  it('owns presentation cleanup before its asynchronous initialization completes', async () => {
    const order: string[] = [];
    const session = new TextSession({ uri: 'memory:/pending', text: '' });
    let initialized!: () => void;
    const pending = new Promise<void>(resolve => {
      initialized = resolve;
    });
    const binding = new EditorBinding({
      provider: { resolveUri: uri => uri, openText: async () => ({ session, release: () => order.push('release') }) },
      uri: 'memory:/pending',
      current: () => true,
      attach: async (_lease, _provider, own) => {
        const detach = () => {
          if (!order.includes('detach')) order.push('detach');
        };
        own(detach);
        await pending;
        return detach;
      },
      changed() {},
      failed: error => {
        throw error;
      }
    });
    binding.start();
    await Promise.resolve();
    binding.close();
    initialized();
    await Promise.resolve();
    expect(order).toEqual(['detach', 'release']);
    binding.close();
    expect(order).toEqual(['detach', 'release']);
  });
  it('unwinds a failed attachment without skipping lease release when cleanup throws', async () => {
    const session = new TextSession({ uri: 'memory:/failed', text: '' });
    const release = vi.fn(),
      failed = vi.fn();
    const binding = new EditorBinding({
      provider: { resolveUri: uri => uri, openText: async () => ({ session, release }) },
      uri: 'memory:/failed',
      current: () => true,
      attach: async (_lease, _provider, own) => {
        own(() => {
          throw new Error('Cleanup failure');
        });
        throw new Error('Attachment failure');
      },
      changed() {},
      failed
    });
    binding.start();
    await expect(binding.completion).rejects.toThrow('Attachment failure');
    expect(release).toHaveBeenCalledOnce();
    expect(binding.ready).toBe(false);
    expect(binding.loading).toBe(false);
    expect(failed.mock.calls.map(([error]) => error.message)).toContain('Attachment failure');
  });
});
