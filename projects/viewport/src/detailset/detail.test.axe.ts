// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import { ViewportDetail } from '@nvidia-elements/viewport/detailset';
import '@nvidia-elements/viewport/viewport/define.js';
import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetail.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => removeFixture(fixture));

  it('should preserve accessible form semantics without introducing a control', async () => {
    fixture = await createFixture(html`
      <nve-viewport-detail>
        <form>
          <label>Report title <input name="title" value="Research" /></label>
          <button type="submit">Save report</button>
        </form>
      </nve-viewport-detail>
    `);
    const element = fixture.querySelector(ViewportDetail.metadata.tag);
    if (!(element instanceof ViewportDetail)) throw new Error('Detailset content fixture is missing.');
    await elementIsStable(element);

    expect(element.hasAttribute('role')).toBe(false);
    expect(element.hasAttribute('tabindex')).toBe(false);
    const results = await runAxe([ViewportDetail.metadata.tag]);
    expect(results.violations.length).toBe(0);
  });

  it('should pass axe check when a default renderer supplies reduced detail', async () => {
    fixture = await createFixture(html`
      <nve-viewport scale="0.4" style="width: 400px; height: 300px">
        <nve-viewport-detailset style="width: 320px; height: 240px">
          <nve-viewport-detail>
            <section aria-label="Training summary">
              <h2 nve-text="heading sm">Training run</h2>
              <label>Run name <input value="Research" /></label>
            </section>
          </nve-viewport-detail>
          <svg slot="overview" role="img" aria-label="Training outline" viewBox="0 0 320 240"></svg>
        </nve-viewport-detailset>
      </nve-viewport>
    `);
    const element = fixture.querySelector(ViewportDetail.metadata.tag);
    if (!(element instanceof ViewportDetail)) throw new Error('Detailset content fixture is missing.');
    await elementIsStable(element);
    await expect.poll(() => element.detailLevel).toBe('reduced');
    await expect.poll(() => element.eligible).toBe(true);

    const results = await runAxe([ViewportDetail.metadata.tag]);
    expect(results.violations.length).toBe(0);
  });
});
