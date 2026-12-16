// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { Badge } from '@nvidia-elements/core/badge';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/core/badge/define.js';

describe(Badge.metadata.tag, () => {
  it('should pass baseline ssr check', async () => {
    const result = await ssrRunner.render(html`<nve-badge>badge</nve-badge>`);
    expect(result.includes('shadowroot="open"')).toBe(true);
    expect(result.includes('nve-badge')).toBe(true);
  });
});
