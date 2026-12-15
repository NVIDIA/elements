// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser } from '@lezer/json';
import { describe, expect, it, vi } from 'vitest';
import { getParser, loadParser, registerLanguageResources, subscribeLanguages } from './registry.js';

describe('language registry', () => {
  it('stores a loader and shares its first attempt through canonical identifiers and aliases', async () => {
    let resolve!: (value: typeof parser) => void;
    const pending = new Promise<typeof parser>(done => (resolve = done));
    const load = vi.fn(() => pending);
    registerLanguageResources({ id: 'Test-Json', aliases: ['test-alias'], loadParser: load });

    expect(load).not.toHaveBeenCalled();
    expect(getParser('test-json')).toBeUndefined();

    const first = loadParser('TEST-JSON');
    expect(loadParser('TEST-ALIAS')).toBe(first);
    await expect.poll(() => load.mock.calls.length).toBe(1);

    resolve(parser);
    await expect(first).resolves.toBe(parser);

    expect(getParser('test-alias')).toBe(parser);
    expect(loadParser('test-json')).toBe(first);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('resolves unknown identifiers without preventing late registration', async () => {
    await expect(loadParser('late-language')).resolves.toBeUndefined();
    expect(getParser('late-language')).toBeUndefined();

    registerLanguageResources({ id: 'late-language', loadParser: () => parser });

    await expect(loadParser('late-language')).resolves.toBe(parser);
  });

  it('rejects invalid identifiers and collisions without partial registration', () => {
    for (const id of ['', ' spaced', 'two words', 'newline\n']) {
      expect(() => registerLanguageResources({ id, loadParser: () => parser })).toThrow();
    }
    registerLanguageResources({ id: 'owner', aliases: ['owner-alias'], loadParser: () => parser });

    expect(() => registerLanguageResources({ id: 'OWNER', loadParser: () => parser })).toThrow();
    expect(() => registerLanguageResources({ id: 'owner-alias', loadParser: () => parser })).toThrow();
    expect(() =>
      registerLanguageResources({
        id: 'other',
        aliases: ['fresh-alias', 'owner-alias'],
        loadParser: () => parser
      })
    ).toThrow();
    expect(getParser('other')).toBeUndefined();
    expect(getParser('fresh-alias')).toBeUndefined();
  });

  it('shares a new attempt after an asynchronous failure and caches its successful result', async () => {
    const error = new Error('offline');
    const load = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(parser);
    registerLanguageResources({ id: 'failed-language', aliases: ['failed-alias'], loadParser: load });

    const first = loadParser('failed-language');
    expect(loadParser('failed-alias')).toBe(first);

    await expect(first).rejects.toBe(error);

    expect(load).toHaveBeenCalledTimes(1);
    expect(getParser('failed-language')).toBeUndefined();

    const retry = loadParser('failed-alias');

    expect(retry).not.toBe(first);
    expect(loadParser('failed-language')).toBe(retry);

    await expect(retry).resolves.toBe(parser);

    expect(getParser('failed-language')).toBe(parser);
    expect(loadParser('failed-alias')).toBe(retry);
    expect(load).toHaveBeenCalledTimes(2);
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
});
