// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test, vi } from 'vitest';

import { DeferredResourceTask } from './deferred-resource.js';

function deferred<T>(): { promise: Promise<T>; reject(error: unknown): void; resolve(value: T): void } {
  let reject!: (error: unknown) => void;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

describe(DeferredResourceTask.name, () => {
  const options = {
    create: (create: () => number) => create(),
    onFailure: () => undefined,
    onReady: () => undefined
  };

  test('retries an activation failure when asked', async () => {
    const task = new DeferredResourceTask<number>();
    const error = new Error('activation failed');
    const reject = () => {
      throw error;
    };
    const load = {
      create: (create: () => number) => create(),
      load: async () => reject,
      retry: 'after-failure'
    } as const;
    const onFailure = vi.fn();

    await expect(task.start(load)).rejects.toBe(error);
    await expect(task.start({ ...load, onFailure })).resolves.toBeUndefined();
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(error);
    await expect(task.start({ ...load, load: async () => () => 3 })).resolves.toBe(3);
  });

  test('deduplicates loading, retains the resource, and releases it exactly once', async () => {
    const release = vi.fn();
    const task = new DeferredResourceTask<number>(release);
    const loaded = deferred<() => number>();
    const onReady = vi.fn();
    const load = vi.fn(() => loaded.promise);
    const start = () => task.start({ ...options, load, onReady });
    const first = start();
    expect(start()).toBe(first);
    const create = vi.fn(() => 1);
    loaded.resolve(create);
    await first;
    await start();
    expect(load).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
    expect(onReady).toHaveBeenCalledOnce();
    expect(task.value).toBe(1);

    task.reset();
    task.reset();
    expect(release).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('skips allocation for an obsolete resolution and leaves the current attempt pending', async () => {
    const task = new DeferredResourceTask<number>();
    const oldLoad = deferred<() => number>();
    const newLoad = deferred<() => number>();
    const onFailure = vi.fn();
    const old = task.start({ ...options, load: () => oldLoad.promise, onFailure });
    task.reset();
    const startCurrent = () => task.start({ ...options, load: () => newLoad.promise, onFailure });
    const current = startCurrent();
    const oldFactory = vi.fn(() => 1);
    oldLoad.resolve(oldFactory);
    await old;
    expect(oldFactory).not.toHaveBeenCalled();
    expect(startCurrent()).toBe(current);

    newLoad.resolve(() => 2);
    await current;
    expect(task.value).toBe(2);
    expect(onFailure).not.toHaveBeenCalled();
  });

  test('silences an obsolete rejection and reports one current activation failure', async () => {
    const release = vi.fn();
    const task = new DeferredResourceTask<number>(release);
    const oldLoad = deferred<() => number>();
    const onFailure = vi.fn();
    const old = task.start({ ...options, load: () => oldLoad.promise, onFailure });
    task.reset();
    oldLoad.reject(new Error('old'));
    await old;
    expect(onFailure).not.toHaveBeenCalled();

    const fail = () => {
      throw new Error('activate');
    };
    const failedLoad = vi.fn(async () => fail);
    const failedOptions = { ...options, load: failedLoad, onFailure };
    await task.start(failedOptions);
    await task.start(failedOptions);
    expect(release).not.toHaveBeenCalled();
    expect(failedLoad).toHaveBeenCalledOnce();
    expect(onFailure).toHaveBeenCalledOnce();
  });

  test('releases a reset resource once even if the readiness callback fails', async () => {
    const release = vi.fn();
    const task = new DeferredResourceTask<number>(release);
    const onFailure = vi.fn();
    const onReady = () => {
      task.reset();
      throw new Error('readiness reset');
    };
    await task.start({ ...options, load: async () => () => 1, onFailure, onReady });
    expect(release).toHaveBeenCalledExactlyOnceWith(1);
    expect(onFailure).not.toHaveBeenCalled();

    const replacement = vi.fn(() => 2);
    await task.start({ ...options, load: async () => replacement, onFailure });
    expect(replacement).toHaveBeenCalledOnce();
  });

  test('releases a value when creation resets its own task', async () => {
    const release = vi.fn();
    const task = new DeferredResourceTask<number>(release);
    const onReady = vi.fn();
    const create = () => {
      task.reset();
      return 1;
    };
    await task.start({ ...options, load: async () => create, onReady });
    expect(task.value).toBeUndefined();
    expect(release).toHaveBeenCalledExactlyOnceWith(1);
    expect(onReady).not.toHaveBeenCalled();
  });
});
