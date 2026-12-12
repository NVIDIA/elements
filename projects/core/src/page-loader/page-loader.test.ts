// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { assert, describe, expect, it, afterEach } from 'vitest';
import { createFixture, elementIsStable, removeFixture, untilEvent } from '@internals/testing';
import { PageLoader } from '@nvidia-elements/core/page-loader';
import '@nvidia-elements/core/page-loader/define.js';

describe(PageLoader.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should open as an auto popover by default', async () => {
    fixture = await createFixture(html`
      <nve-page-loader></nve-page-loader>
    `);
    const element = fixture.querySelector(PageLoader.metadata.tag);
    await elementIsStable(element);

    expect(element.getAttribute('popover')).toBe('auto');
    expect(element.matches(':popover-open')).toBe(true);
  });

  it('should center the loading indicator in the viewport', async () => {
    fixture = await createFixture(html`<nve-page-loader></nve-page-loader>`);
    const element = fixture.querySelector(PageLoader.metadata.tag);
    assert(element);
    await elementIsStable(element);

    const ring = element.shadowRoot?.querySelector('[part="progress-ring"]');
    assert(ring);
    const { top, height } = ring.getBoundingClientRect();
    expect(top + height / 2).toBeCloseTo(window.innerHeight / 2);
    expect(element.getBoundingClientRect()).toMatchObject({ top: 0, height: window.innerHeight });
  });

  it('should start closed with hidden and respond to property changes', async () => {
    fixture = await createFixture(html`
      <nve-page-loader hidden>Fetching results</nve-page-loader>
    `);
    const element = fixture.querySelector(PageLoader.metadata.tag);
    await elementIsStable(element);

    expect(element.hidden).toBe(true);
    expect(element.matches(':popover-open')).toBe(false);

    element.hidden = false;
    await elementIsStable(element);
    expect(element.hasAttribute('hidden')).toBe(false);
    expect(element.matches(':popover-open')).toBe(true);

    element.hidden = true;
    await elementIsStable(element);
    expect(element.hasAttribute('hidden')).toBe(true);
    expect(element.matches(':popover-open')).toBe(false);
  });

  it('should reflect native opening and auto dismissal', async () => {
    fixture = await createFixture(html`
      <nve-page-loader hidden></nve-page-loader>
      <div popover="auto">Other popover</div>
    `);
    const element = fixture.querySelector(PageLoader.metadata.tag);
    await elementIsStable(element);

    const opened = untilEvent(element, 'toggle');
    element.showPopover();
    await opened;
    await elementIsStable(element);
    expect(element.hidden).toBe(false);
    expect(element.hasAttribute('hidden')).toBe(false);

    const closed = untilEvent(element, 'toggle');
    fixture.querySelector<HTMLDivElement>('div[popover]').showPopover();
    await closed;
    await elementIsStable(element);
    expect(element.matches(':popover-open')).toBe(false);
    expect(element.hidden).toBe(true);
    expect(element.hasAttribute('hidden')).toBe(true);
  });

  it('should reopen a visible loader when reattached', async () => {
    fixture = await createFixture(html`
      <nve-page-loader></nve-page-loader>
    `);
    const element = fixture.querySelector(PageLoader.metadata.tag);
    await elementIsStable(element);

    element.remove();
    expect(element.matches(':popover-open')).toBe(false);

    fixture.append(element);
    await elementIsStable(element);
    expect(element.matches(':popover-open')).toBe(true);
  });
});
