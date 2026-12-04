// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';

import { define } from '@nvidia-elements/foundations/internal/define';

describe('detailset registration', () => {
  let fixture: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture();
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('exports the family without side effects and initializes detail upgraded after its parent renders', async () => {
    fixture.innerHTML = `
      <nve-viewport style="width: 400px; height: 300px">
        <nve-viewport-detailset style="width: 240px; height: 180px">
          <nve-viewport-detail>Application content</nve-viewport-detail>
        </nve-viewport-detailset>
      </nve-viewport>
    `;

    const family = await import(/* @vite-ignore */ new URL('../../dist/detailset/index.js', import.meta.url).href);

    expect(customElements.get('nve-viewport')).toBeUndefined();
    expect(customElements.get('nve-viewport-detailset')).toBeUndefined();
    expect(customElements.get('nve-viewport-detail')).toBeUndefined();

    await import(/* @vite-ignore */ new URL('../../dist/viewport/define.js', import.meta.url).href);
    define(family.ViewportDetailSet);

    const viewport = fixture.querySelector('nve-viewport');
    const detailset = fixture.querySelector('nve-viewport-detailset');
    const content = fixture.querySelector('nve-viewport-detail');
    if (!viewport || !detailset || !content) {
      throw new Error('Missing detailset family.');
    }
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);
    await elementIsStable(detailset);

    expect(customElements.get('nve-viewport-detail')).toBeUndefined();
    expect(content._setState).toBeUndefined();

    await import(/* @vite-ignore */ new URL('../../dist/detailset/define.js', import.meta.url).href);

    expect(customElements.get('nve-viewport-detailset')).toBe(family.ViewportDetailSet);
    expect(customElements.get('nve-viewport-detail')).toBe(family.ViewportDetail);
    expect(customElements.get('nve-viewport')).toBeDefined();
    expect(customElements.get('nve-viewport-minimap')).toBeUndefined();

    await elementIsStable(detailset);
    await elementIsStable(content);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
  });
});
