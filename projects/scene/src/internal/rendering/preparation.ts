// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { scenePlatform } from '../gpu/platform.js';

export { PREPARATION_CHUNK_SIZE, runPreparationSync } from '../algorithms/chunk-traversal.js';

/** Cancellation and scheduling boundary shared by renderer-owned preparation. */
export interface PreparationContext {
  readonly isCurrent: () => boolean;
  readonly yield: () => Promise<void>;
}

export function createPreparationContext(isCurrent: () => boolean): PreparationContext {
  return { isCurrent, yield: () => scenePlatform.yieldForPreparation() };
}

const AWAITING_FIRST_CHUNK = { done: false, value: undefined } as const;

/**
 * Runs a bounded traversal after an initial yield and schedules between its steps.
 * Traversals allocate inside next(), yield after bounded work, and return their result on completion.
 * Cancellation closes the traversal and discards its result, including a completed obsolete result.
 */
export async function runPreparation<Result>(
  steps: Iterator<void, Result, void>,
  context: PreparationContext,
  start: 'yield' | 'continue' = 'yield'
): Promise<Result | undefined> {
  let step: IteratorResult<void, Result> = AWAITING_FIRST_CHUNK;
  let complete = false;
  try {
    if (start === 'continue') step = steps.next();
    while (!step.done) {
      if (!(await yieldPreparation(context))) return undefined;
      step = steps.next();
    }
    complete = true;
    return context.isCurrent() ? step.value : undefined;
  } finally {
    if (!complete) steps.return?.();
  }
}

/** Continues inside an enclosing task that has passed its initial yield. */
export function resumePreparation<Result>(steps: Iterator<void, Result, void>, context: PreparationContext) {
  return runPreparation(steps, context, 'continue');
}

/** Yields to the browser before or between chunks, then checks for cancellation. */
export async function yieldPreparation(context: PreparationContext): Promise<boolean> {
  await context.yield();
  return context.isCurrent();
}
