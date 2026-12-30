// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { PickCoordinator } from './coordinator.js';

describe(PickCoordinator.name, () => {
  it('releases pointer down/up/click in request order despite completion order', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const down = Promise.withResolvers<string>();
    const up = Promise.withResolvers<string>();
    const click = Promise.withResolvers<string>();

    coordinator.request('ordered', () => down.promise, complete);
    coordinator.request('ordered', () => up.promise, complete);
    coordinator.request('ordered', () => click.promise, complete);
    click.resolve('click');
    up.resolve('up');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(complete).not.toHaveBeenCalled();
    down.resolve('down');

    await vi.waitFor(() => expect(complete.mock.calls).toEqual([['down'], ['up'], ['click']]));
  });

  it('releases later ordered requests after an earlier readback rejects', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const down = Promise.withResolvers<string>();
    coordinator.request('ordered', () => down.promise, complete);
    coordinator.request('ordered', () => 'click', complete);
    down.reject(new Error('map failed'));

    await vi.waitFor(() => expect(complete.mock.calls).toEqual([['click']]));
  });

  it('runs one hover resolver at a time and only completes the latest queued request', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const active = Promise.withResolvers<string>();
    const readQueued = vi.fn((index: number) => String(index));
    coordinator.request('hover', () => active.promise, complete);
    for (let index = 2; index <= 100; index += 1) {
      coordinator.request('hover', () => readQueued(index), complete);
    }

    await Promise.resolve();
    expect(readQueued).not.toHaveBeenCalled();
    active.resolve('stale');

    await vi.waitFor(() => expect(complete.mock.calls).toEqual([['100']]));
    expect(readQueued.mock.calls).toEqual([[100]]);
  });

  it('suppresses failed readbacks and still delivers a successful miss', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const active = Promise.withResolvers<string>();
    coordinator.request('hover', () => active.promise, complete);
    coordinator.request('hover', () => Promise.reject(new Error('current')), complete);

    active.reject(new Error('superseded'));
    await vi.waitFor(() => expect(coordinator.hasPendingCompletions).toBe(false));
    expect(complete).not.toHaveBeenCalled();

    coordinator.request('hover', () => null, complete);
    await vi.waitFor(() => expect(complete.mock.calls).toEqual([[null]]));
  });

  it('cancels active and queued hover requests without canceling ordered requests', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const active = Promise.withResolvers<string>();
    const readQueued = vi.fn(() => 'queued');
    coordinator.request('hover', () => active.promise, complete);
    coordinator.request('hover', readQueued, complete);
    coordinator.request('ordered', () => 'click', complete);

    coordinator.cancelHover();
    active.resolve('late');

    await vi.waitFor(() => expect(complete.mock.calls).toEqual([['click']]));
    expect(readQueued).not.toHaveBeenCalled();
  });

  it('discards callbacks for ordered and hover reads on a retired queue', async () => {
    const coordinator = new PickCoordinator<string>();
    const complete = vi.fn();
    const active = Promise.withResolvers<string>();
    const readQueued = vi.fn(() => 'queued');
    coordinator.request('hover', () => active.promise, complete);
    coordinator.request('hover', readQueued, complete);
    coordinator.request('ordered', () => 'click', complete);

    coordinator.discardCompletions();
    active.resolve('stale');

    await vi.waitFor(() => expect(readQueued).toHaveBeenCalledOnce());
    expect(complete).not.toHaveBeenCalled();
  });
});
