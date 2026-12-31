// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { requiredAt } from '../../../test/values.js';
import { startGenerationTask, type GenerationOwner, type GenerationTask } from './generation-tasks.js';

describe(startGenerationTask.name, () => {
  it('settles and clears the current task exactly once', () => {
    const owner: GenerationOwner<number> = {};
    const task = startGenerationTask(owner, 1);
    const isCurrent = task.isCurrent;
    expect(owner.pending).toBe(task);
    expect(task.value).toBe(1);
    expect(isCurrent()).toBe(true);
    expect(task.complete()).toBe(true);
    expect(owner.pending).toBeUndefined();
    expect(isCurrent()).toBe(false);
    expect(task.complete()).toBe(false);
  });

  it('supersedes reused inputs without allowing an old task to remove its replacement', () => {
    const owner: GenerationOwner<object> = {};
    const value = {};
    const first = startGenerationTask(owner, value);
    const second = startGenerationTask(owner, value);
    expect(first.isCurrent()).toBe(false);
    expect(first.complete()).toBe(false);
    expect(second.isCurrent()).toBe(true);
    expect(owner.pending).toBe(second);
    expect(second.value).toBe(value);
  });

  it('clears only the task on its owner and allows updating an active input', () => {
    const firstOwner: GenerationOwner<{ source: number }> = {};
    const secondOwner: GenerationOwner<{ source: number }> = {};
    const first = startGenerationTask(firstOwner, { source: 1 });
    const second = startGenerationTask(secondOwner, { source: 2 });
    second.value.source = 3;
    firstOwner.pending?.complete();
    expect(first.isCurrent()).toBe(false);
    expect(firstOwner.pending).toBeUndefined();
    expect(second.value.source).toBe(3);
    expect(second.isCurrent()).toBe(true);
  });

  it('preserves generation ownership through a deterministic mixed sequence of late settlements', () => {
    const owners: GenerationOwner<number>[] = Array.from({ length: 5 }, () => ({}));
    const current = new Map<GenerationOwner<number>, GenerationTask<number>>();
    const attempts: { owner: GenerationOwner<number>; task: GenerationTask<number> }[] = [];
    let seed = 17;
    for (let step = 0; step < 200; step += 1) {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      const owner = requiredAt(owners, seed % owners.length);
      const operation = (seed >>> 8) % 3;
      if (operation === 0 || attempts.length === 0) {
        const task = startGenerationTask(owner, step);
        current.set(owner, task);
        attempts.push({ owner, task });
      } else {
        const attempt = requiredAt(attempts, (seed >>> 16) % attempts.length);
        const isCurrent = current.get(attempt.owner) === attempt.task;
        expect(attempt.task.complete()).toBe(isCurrent);
        if (isCurrent) current.delete(attempt.owner);
      }
      for (const attempt of attempts)
        expect(attempt.task.isCurrent()).toBe(current.get(attempt.owner) === attempt.task);
      for (const knownOwner of owners) expect(knownOwner.pending).toBe(current.get(knownOwner));
    }
  });
});
