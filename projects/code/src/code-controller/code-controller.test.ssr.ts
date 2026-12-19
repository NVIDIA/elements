// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { ssrRunner } from '@internals/vite';
import './define.js';

describe('nve-code-controller server rendering', () => {
  it('preserves consumer content without constructing an editing engine', async () => {
    const result = await ssrRunner.render(
      html`<nve-code-controller><p class="fallback">Consumer fallback</p></nve-code-controller>`
    );
    expect(result).toContain('shadowroot="open"');
    expect(result).toContain('Consumer fallback');
    expect(result).not.toContain('contenteditable="true"');
  });
});
