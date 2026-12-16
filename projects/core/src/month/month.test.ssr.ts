// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { Month } from '@nvidia-elements/core/month';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/core/month/define.js';

describe(Month.metadata.tag, () => {
  it('should pass baseline ssr check', async () => {
    const result = await ssrRunner.render(html`
      <nve-month>
        <label>label</label>
        <input type="month" />
      </nve-month>
    `);
    expect(result.includes('shadowroot="open"')).toBe(true);
    expect(result.includes('nve-month')).toBe(true);
  });
});
