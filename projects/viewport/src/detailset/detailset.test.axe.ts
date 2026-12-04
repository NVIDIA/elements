// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';

import { ViewportDetail, ViewportDetailSet } from '@nvidia-elements/viewport/detailset';

import '@nvidia-elements/viewport/viewport/define.js';
import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetailSet.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should pass axe check with interactive content and authored alternatives', async () => {
    fixture = await createFixture(html`
      <nve-viewport style="width: 400px; height: 300px">
        <nve-viewport-detailset style="width: 320px; height: 240px">
          <nve-viewport-detail>
            <form>
              <label>Deployment name <input name="deployment" value="Research" /></label>
              <button type="submit">Save deployment</button>
            </form>
          </nve-viewport-detail>
          <nve-viewport-detail slot="reduced">
            <section aria-label="Deployment summary">
              <h2 nve-text="heading sm">Research deployment</h2>
              <p nve-text="body">Three replicas are healthy.</p>
            </section>
          </nve-viewport-detail>
          <nve-viewport-detail slot="overview">
            <svg role="img" aria-label="Research deployment outline" viewBox="0 0 320 240">
              <rect x="20" y="20" width="280" height="200" fill="currentColor"></rect>
            </svg>
          </nve-viewport-detail>
        </nve-viewport-detailset>
      </nve-viewport>
    `);
    const element = fixture.querySelector(ViewportDetailSet.metadata.tag);
    const content = fixture.querySelector(ViewportDetail.metadata.tag);
    if (!(element instanceof ViewportDetailSet) || !(content instanceof ViewportDetail)) {
      throw new Error('DetailSet fixture is missing.');
    }
    await elementIsStable(element);

    await expect.poll(() => content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(true);

    await elementIsStable(element);

    const results = await runAxe([ViewportDetailSet.metadata.tag]);

    expect(results.violations.length).toBe(0);
  });
});
