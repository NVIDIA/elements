// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Read a fixture entry and identify the missing index when test data is incomplete. */
export function requiredAt<Value>(values: ArrayLike<Value>, index: number): Value {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing entry ${index} in a fixture of length ${values.length}.`);
  return value;
}
