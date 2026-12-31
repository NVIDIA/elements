// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Reads a dense slot without coercion. The caller establishes that the index is in bounds. */
export function readInBounds<Value>(values: ArrayLike<Value>, index: number): Value {
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- @hotpath The caller guarantees a populated slot.
  return values[index]!;
}

// Keep spatial index reads specialized even when other dense arrays have different element types.
export function readFloat64(values: Float64Array, index: number): number {
  return values[index] ?? 0;
}

/** Counts, offsets, and strides must address storage without integer rounding. */
export function isSafeCount(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}
