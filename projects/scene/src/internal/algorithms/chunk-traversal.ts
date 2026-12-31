// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export function assertChunkSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('Chunk size must be a positive safe integer.');
}

/** Visits half-open spans, yielding after every full chunk, including an exact final chunk. */
export function* visitChunks(
  length: number,
  chunkSize: number,
  visit: (start: number, end: number) => void
): Generator<void, void, void> {
  assertChunkSize(chunkSize);
  if (!Number.isSafeInteger(length) || length < 0) throw new RangeError('Length must be a nonnegative safe integer.');
  for (let start = 0; start < length; start += chunkSize) {
    visit(start, Math.min(start + chunkSize, length));
    if (start + chunkSize <= length) yield;
  }
}

/** Work units processed before a preparation task yields to browser work. */
export const PREPARATION_CHUNK_SIZE = 16_384;

/** Runs a bounded traversal to completion without scheduling between its steps. */
export function runPreparationSync<Result>(steps: Iterator<void, Result, void>): Result {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
