// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser } from '@lezer/json';
import { describe, expect, it, vi } from 'vitest';

import { getParser, loadParser, registerLanguageResources, subscribeLanguages } from './registry.js';

describe('language registry', () => {
  it('preserves the first loader across repeated registrations', async () => {
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    const load = vi.fn(() => pending);
    const replacement = vi.fn(() => parser);
    const notify = vi.fn();
    const stop = subscribeLanguages(notify);
    try {
      registerLanguageResources({ id: 'Test-Json', aliases: ['test-alias'], loadParser: load });

      registerLanguageResources({ id: 'TEST-JSON', loadParser: replacement });
      expect(notify).toHaveBeenCalledTimes(1);
      expect(load).not.toHaveBeenCalled();
      expect(getParser('test-json')).toBeUndefined();

      const first = loadParser('TEST-JSON');
      expect(loadParser('TEST-ALIAS')).toBe(first);
      await expect.poll(() => load.mock.calls.length).toBe(1);

      registerLanguageResources({ id: 'TEST-JSON', loadParser: replacement });
      expect(loadParser('test-alias')).toBe(first);

      resolve(parser);
      await expect(first).resolves.toBe(parser);

      registerLanguageResources({ id: 'TEST-JSON', loadParser: replacement });
      expect(notify).toHaveBeenCalledTimes(2);
      expect(replacement).not.toHaveBeenCalled();
      expect(getParser('test-alias')).toBe(parser);
      expect(loadParser('test-json')).toBe(first);
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      stop();
    }
  });

  it('registers available aliases once without replacing existing names', async () => {
    registerLanguageResources({ id: 'owner', aliases: ['owner-alias'], loadParser: () => parser });
    const originalLoad = loadParser('owner');
    await originalLoad;
    const load = vi.fn(() => parser);
    const notify = vi.fn();
    const stop = subscribeLanguages(notify);
    try {
      registerLanguageResources({ id: 'OWNER-ALIAS', aliases: ['ignored'], loadParser: load });
      expect(notify).not.toHaveBeenCalled();
      await expect(loadParser('ignored')).resolves.toBeUndefined();

      registerLanguageResources({
        id: 'other',
        aliases: ['OWNER', 'owner-alias', 'other', 'fresh-alias', 'FRESH-ALIAS'],
        loadParser: load
      });
      expect(notify).toHaveBeenCalledExactlyOnceWith(['other', 'fresh-alias']);
      expect(load).not.toHaveBeenCalled();
      expect(loadParser('owner-alias')).toBe(originalLoad);

      const otherLoad = loadParser('other');
      expect(loadParser('fresh-alias')).toBe(otherLoad);
      await expect(otherLoad).resolves.toBe(parser);

      expect(loadParser('owner-alias')).toBe(originalLoad);
      expect(getParser('owner-alias')).toBe(parser);
      expect(notify).toHaveBeenCalledTimes(2);
      expect(notify).toHaveBeenLastCalledWith(['other', 'fresh-alias']);
    } finally {
      stop();
    }
  });

  it('registers a language once when its entrypoint is evaluated through different URLs', async () => {
    const notify = vi.fn();
    const stop = subscribeLanguages(notify);
    try {
      const url = new URL('/src/languages/typescript.ts', window.location.origin);
      const first = await import(/* @vite-ignore */ url.href);

      url.searchParams.set('registration', 'repeat');
      const repeated = await import(/* @vite-ignore */ url.href);

      expect(repeated).not.toBe(first);
      expect(notify).toHaveBeenCalledExactlyOnceWith(['typescript']);
      expect(getParser('typescript')).toBeUndefined();
    } finally {
      stop();
    }
  });

  it('rejects invalid identifiers and aliases without partial registration', async () => {
    expect(() => registerLanguageResources({ id: '', loadParser: () => parser })).toThrow();
    expect(() => registerLanguageResources({ id: ' spaced', loadParser: () => parser })).toThrow();
    expect(() => registerLanguageResources({ id: 'two words', loadParser: () => parser })).toThrow();
    expect(() => registerLanguageResources({ id: 'newline\n', loadParser: () => parser })).toThrow();

    expect(() =>
      registerLanguageResources({
        id: 'invalid-alias-owner',
        aliases: ['valid-alias', 'invalid alias'],
        loadParser: () => parser
      })
    ).toThrow();
    await expect(loadParser('invalid-alias-owner')).resolves.toBeUndefined();
    await expect(loadParser('valid-alias')).resolves.toBeUndefined();
  });

  it('captures registration inputs rather than retaining mutable definitions', async () => {
    const aliases = ['snapshot-alias'];
    const load = vi.fn(() => parser);
    const replacement = vi.fn(() => parser);
    const definition = { id: 'snapshot', aliases, loadParser: load };
    registerLanguageResources(definition);
    definition.id = 'changed';
    definition.loadParser = replacement;
    aliases.push('not-registered');

    await expect(loadParser('snapshot-alias')).resolves.toBe(parser);

    expect(getParser('changed')).toBeUndefined();
    expect(getParser('not-registered')).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
    expect(replacement).not.toHaveBeenCalled();
  });

  it('resolves unknown identifiers without preventing late registration', async () => {
    await expect(loadParser('late-language')).resolves.toBeUndefined();
    expect(getParser('late-language')).toBeUndefined();

    registerLanguageResources({ id: 'late-language', loadParser: () => parser });

    await expect(loadParser('late-language')).resolves.toBe(parser);
  });

  it('retries the original loader after failure and repeated registration', async () => {
    const error = new Error('offline');
    const load = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(parser);
    registerLanguageResources({ id: 'failed-language', aliases: ['failed-alias'], loadParser: load });

    const first = loadParser('failed-language');
    expect(loadParser('failed-alias')).toBe(first);

    await expect(first).rejects.toBe(error);

    const replacement = vi.fn(() => parser);
    registerLanguageResources({ id: 'failed-language', loadParser: replacement });
    expect(load).toHaveBeenCalledTimes(1);
    expect(getParser('failed-language')).toBeUndefined();

    const retry = loadParser('failed-alias');

    expect(retry).not.toBe(first);
    expect(loadParser('failed-language')).toBe(retry);

    await expect(retry).resolves.toBe(parser);

    expect(getParser('failed-language')).toBe(parser);
    expect(loadParser('failed-alias')).toBe(retry);
    expect(load).toHaveBeenCalledTimes(2);
    expect(replacement).not.toHaveBeenCalled();
  });

  it('allows another attempt after synchronous loader failures or invalid output', async () => {
    const error = new Error('configuration failed');
    const load = vi
      .fn(() => parser)
      .mockImplementationOnce(() => {
        throw error;
      });
    const invalid = vi.fn().mockResolvedValueOnce({}).mockResolvedValue(parser);
    registerLanguageResources({ id: 'throwing-language', loadParser: load });
    registerLanguageResources({ id: 'invalid-language', loadParser: invalid });

    await expect(loadParser('throwing-language')).rejects.toBe(error);
    await expect(loadParser('throwing-language')).resolves.toBe(parser);
    await expect(loadParser('invalid-language')).rejects.toThrow('Expected a Lezer parser');
    await expect(loadParser('invalid-language')).resolves.toBe(parser);

    expect(load).toHaveBeenCalledTimes(2);
    expect(invalid).toHaveBeenCalledTimes(2);
  });

  it('notifies availability and respects unsubscription', async () => {
    const notify = vi.fn();
    const stop = subscribeLanguages(notify);
    registerLanguageResources({ id: 'observed-language', aliases: ['observed-alias'], loadParser: () => parser });

    expect(notify).toHaveBeenCalledWith(['observed-language', 'observed-alias']);
    await loadParser('observed-language');

    expect(getParser('observed-language')).toBe(parser);
    expect(notify).toHaveBeenCalledTimes(2);

    stop();
    registerLanguageResources({ id: 'unobserved-language', loadParser: () => parser });
    await loadParser('unobserved-language');

    expect(notify).toHaveBeenCalledTimes(2);
  });
});
