// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

import { DashboardPanel, DashboardPanelContent } from '@nvidia-elements/core/dashboard';

import '@nvidia-elements/core/dashboard/define.js';

describe(DashboardPanelContent.metadata.tag, () => {
  let fixture: HTMLElement;
  let panel: DashboardPanel;
  let element: DashboardPanelContent;
  let applicationContent: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-dashboard-panel style="inline-size: 320px; block-size: 320px;">
        <nve-dashboard-panel-header>Header</nve-dashboard-panel-header>
        <nve-dashboard-panel-content style="--padding: 12px;">
          <div style="block-size: 100%;">Application content</div>
        </nve-dashboard-panel-content>
        <nve-dashboard-panel-footer>Footer</nve-dashboard-panel-footer>
      </nve-dashboard-panel>
    `);
    panel = fixture.querySelector(DashboardPanel.metadata.tag)!;
    element = panel.querySelector(DashboardPanelContent.metadata.tag)!;
    applicationContent = element.querySelector('div')!;
    await elementIsStable(panel);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(DashboardPanelContent.metadata.tag)).toBeDefined();
  });

  it('should project supplied content through its default slot', () => {
    const slot = element.shadowRoot!.querySelector('slot')!;

    expect(slot.assignedElements()).toEqual([applicationContent]);
  });

  it('should fill the panel body and let slotted content fill the padded area', () => {
    const body = panel.shadowRoot!.querySelector<HTMLElement>('.body')!;
    const bodyHeight = body.getBoundingClientRect().height;

    expect(element.getBoundingClientRect().height).toBeCloseTo(bodyHeight);
    expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight - 24);
    expect(body.scrollHeight).toBe(body.clientHeight);

    panel.style.blockSize = '440px';
    expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight + 120 - 24);

    panel.style.blockSize = '320px';
    expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight - 24);
  });

  it('should keep taller content scrollable inside the panel body', () => {
    const body = panel.shadowRoot!.querySelector<HTMLElement>('.body')!;
    const footer = panel.querySelector('nve-dashboard-panel-footer')!;
    const footerTop = footer.getBoundingClientRect().top;
    applicationContent.style.minBlockSize = '480px';

    expect(element.getBoundingClientRect().height).toBeCloseTo(body.getBoundingClientRect().height);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(footer.getBoundingClientRect().top).toBeCloseTo(footerTop);
    body.scrollTop = body.scrollHeight;
    expect(body.scrollTop).toBeGreaterThan(0);
  });
});
