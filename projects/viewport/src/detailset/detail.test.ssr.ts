// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { ssrRunner } from '@internals/vite';
import { ViewportDetail } from '@nvidia-elements/viewport/detailset';
import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetail.metadata.tag, () => {
  it('should retain authored content without adding control semantics on the server', async () => {
    const result = await ssrRunner.render(html`
      <nve-viewport-detail>
        <form><label>Report title <input name="title" value="Research" /></label></form>
      </nve-viewport-detail>
    `);

    expect(result).toContain('shadowroot="open"');
    expect(result).toContain(ViewportDetail.metadata.tag);
    expect(result).toContain('<slot>');
    expect(result).toContain('<label>Report title');
    expect(result).toContain('value="Research"');
    const host = result.match(/<nve-viewport-detail\b[^>]*>/)?.[0];
    expect(host).toBeDefined();
    expect(host).not.toContain('tabindex=');
    expect(host).not.toContain('role=');
  });
});
