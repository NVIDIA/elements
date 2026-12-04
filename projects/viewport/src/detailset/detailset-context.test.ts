// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
import { isDetailReceiver, prepareDetail, refreshDetailset, requestDetailsetUpdate } from './detailset-context.js';

describe('detail family contract', () => {
  it('recognizes only an instance offering the private prepare operation', () => {
    const element = document.createElement('div');
    expect(isDetailReceiver(element)).toBe(false);
    Object.defineProperty(element, prepareDetail, { value: true, configurable: true });
    expect(isDetailReceiver(element)).toBe(false);
    const prepare = vi.fn();
    Object.defineProperty(element, prepareDetail, { value: prepare });
    expect(isDetailReceiver(element)).toBe(true);
  });

  it('requests only its supplied parent without looking for an ancestor owner', () => {
    const owner = document.createElement('div');
    const wrapper = document.createElement('div');
    owner.append(wrapper);
    const refresh = vi.fn();
    Object.defineProperty(owner, refreshDetailset, { value: refresh });
    requestDetailsetUpdate(null);
    requestDetailsetUpdate(wrapper);
    expect(refresh).not.toHaveBeenCalled();
    requestDetailsetUpdate(owner);
    expect(refresh).toHaveBeenCalledOnce();
  });
});
