// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';

import { Registration } from './registration.js';

it('keeps checked reads in sync with registration, replacement and deletion', () => {
  const states = new Registration<object, object>('Missing registration.');
  const key = {};
  expect(states.get(key)).toBeUndefined();
  expect(() => states.require(key)).toThrow(new TypeError('Missing registration.'));
  const first = {};
  const second = {};
  states.set(key, first);
  expect(states.require(key)).toBe(first);
  states.set(key, second);
  expect(states.require(key)).toBe(second);
  states.delete(key);
  expect(() => states.require(key)).toThrow(TypeError);
});
