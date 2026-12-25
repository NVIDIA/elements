// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { vi } from 'vitest';

/** Inspect a method spy without calling the method outside its receiver. */
export function getMock<Owner extends object, Key extends keyof Owner>(
  owner: Owner,
  key: Key
): ReturnType<typeof vi.mocked<Owner>>[Key] {
  if (!vi.isMockFunction(owner[key])) throw new Error(`Expected a mock for ${String(key)}.`);
  return vi.mocked(owner)[key];
}
