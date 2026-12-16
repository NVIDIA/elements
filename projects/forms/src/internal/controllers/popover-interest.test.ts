// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { getPopoverInterest, popoverInterest } from './popover-interest.js';

describe('popover interest', () => {
  it('should look up the capability on the target element', () => {
    const behavior = {
      link() {},
      unlink() {},
      enter() {},
      leave() {},
      handleAction: () => true
    };
    const target = Object.assign(document.createElement('div'), { [popoverInterest]: behavior });

    expect(getPopoverInterest(target)).toBe(behavior);
    expect(getPopoverInterest(document.createElement('div'))).toBeUndefined();
    expect(getPopoverInterest(null)).toBeUndefined();
  });
});
