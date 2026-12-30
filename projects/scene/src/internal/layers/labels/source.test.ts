// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { labelSourceTexts } from './data.js';

describe('label source texts', () => {
  it('keeps producer text ownership and distinguishes otherwise identical source objects', () => {
    const source = Object.freeze({});
    const unrelated = Object.freeze({});
    const texts = ['one', 'two'];
    labelSourceTexts.set(source, texts);
    expect(labelSourceTexts.get(source)).toBe(texts);
    expect(labelSourceTexts.get(unrelated)).toBeUndefined();
    labelSourceTexts.set(source, []);
    expect(labelSourceTexts.get(source)).toEqual([]);
    expect(texts).toEqual(['one', 'two']);
  });
});
