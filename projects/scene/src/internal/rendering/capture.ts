// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { createPreparationContext, PREPARATION_CHUNK_SIZE, type PreparationContext } from './preparation.js';

/** A synchronous assignment must fit one preparation chunk before allocating snapshots. */
export class SynchronousCaptureLimitError extends RangeError {
  constructor(property: 'geometry' | 'grid') {
    super(`Input exceeds the synchronous capture limit; assign ${property} and await loadComplete for large inputs.`);
  }
}

export function assertSynchronousCapture(length: number, property: 'geometry' | 'grid'): void {
  if (length > PREPARATION_CHUNK_SIZE) throw new SynchronousCaptureLimitError(property);
}

/** Reports invalid input while allowing callers to defer an oversized capture. */
export function tryCaptureSnapshot<Value>(
  input: unknown,
  capture: (input: unknown) => Value,
  {
    validate,
    onLimit = 'defer'
  }: {
    readonly validate?: (snapshot: Value) => void;
    readonly onLimit?: 'defer' | 'invalid';
  } = {}
): { readonly snapshot: Value | undefined; readonly invalid: boolean } {
  let snapshot: Value | undefined;
  try {
    snapshot = capture(input);
    validate?.(snapshot);
    return { snapshot, invalid: false };
  } catch (error) {
    if (onLimit === 'defer' && error instanceof SynchronousCaptureLimitError) throw error;
    return { snapshot, invalid: true };
  }
}

const CAPTURE_COMPLETE = Promise.resolve();

/** Tracks one borrowed input until the caller can atomically publish its private snapshot. */
export class SnapshotCapture {
  #generation = 0;
  readonly #onFailure?: (error: unknown) => void;
  readonly #cancellationMessage: string;
  complete: Promise<void> = CAPTURE_COMPLETE;

  constructor(onFailure?: (error: unknown) => void, cancellationMessage = 'Snapshot capture cancelled.') {
    this.#cancellationMessage = cancellationMessage;
    this.#onFailure = onFailure;
  }

  cancel(): void {
    this.#generation += 1;
    this.complete = CAPTURE_COMPLETE;
  }

  /** Checks ownership at settlement, immediately before any supplied publication callback. */
  run<Result>(
    capture: (context: PreparationContext) => Promise<Result>,
    { signal, publish }: { signal?: AbortSignal; publish?: (result: Result) => void } = {}
  ): Promise<void> {
    const generation = ++this.#generation;
    const context = createPreparationContext(() => generation === this.#generation && !signal?.aborted);
    const pending = capture(context)
      .then(result => {
        if (!context.isCurrent()) throw new DOMException(this.#cancellationMessage, 'AbortError');
        publish?.(result);
      })
      .catch((error: unknown) => {
        if (context.isCurrent()) this.#onFailure?.(error);
        throw error;
      });
    this.complete = pending;
    void pending.catch(() => {});
    return pending;
  }
}

/** Copies and validates 16,384-scalar ranges, yielding after at most four ranges per task. */
export function* copySnapshot<T extends Float32Array | Uint32Array | Uint8Array>(
  source: T,
  target: T,
  validate: (values: T) => void
): Generator<void, T> {
  for (let start = 0; start < source.length; start += PREPARATION_CHUNK_SIZE) {
    const end = Math.min(source.length, start + PREPARATION_CHUNK_SIZE);
    target.set(source.subarray(start, end), start);
    validate(target.subarray(start, end) as T);
    if (end < source.length && end % (PREPARATION_CHUNK_SIZE * 4) === 0) yield;
  }
  return target;
}
