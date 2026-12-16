// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { ViewportDetailSet } from '@nvidia-elements/viewport/detailset';

import { ssrRunner } from '@internals/vite';

import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetailSet.metadata.tag, () => {
  it('should render a default slot and retain authored alternatives on the server', async () => {
    const result = await ssrRunner.render(html`
      <nve-viewport-detailset container="flat" style="width: 480px; height: 320px">
        <nve-viewport-detail>
          <article id="full-content"
            ><h2 nve-text="heading sm">Full report</h2><p nve-text="body">Report details.</p></article
          >
        </nve-viewport-detail>
        <article slot="reduced"><h2 nve-text="heading sm">Report summary</h2></article>
        <svg slot="overview" role="img" aria-label="Report outline" viewBox="0 0 480 320"></svg>
      </nve-viewport-detailset>
    `);

    expect(result).toContain('shadowroot="open"');
    expect(result).toContain(ViewportDetailSet.metadata.tag);
    expect(result).toContain('<nve-viewport-detail>');
    expect(result).toContain('style="width: 480px; height: 320px"');
    expect(result).toMatch(/<slot\s*>/);
    expect(result).toContain('slot name="reduced"');
    expect(result).toContain('slot name="overview"');
    expect(result).toMatch(/<article\s+id="full-content"\s*>/);
    expect(result).toContain('Full report');
    expect(result).toContain('Report summary');
    expect(result).toContain('Report outline');
  });
});
