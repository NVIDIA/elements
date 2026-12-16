// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { ControlGroup, ControlMessage } from '@nvidia-elements/core/forms';

import { createFixture, removeFixture, elementIsStable } from '@internals/testing';
import '@nvidia-elements/core/forms/define.js';

describe(ControlGroup.metadata.tag, () => {
  let fixture: HTMLElement;
  let label: HTMLLabelElement;
  let element: ControlGroup;
  let message: ControlMessage;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control-group>
        <label>group</label>
        <nve-control-message>message</nve-control-message>
      </nve-control-group>
    `);
    element = fixture.querySelector(ControlGroup.metadata.tag);
    message = fixture.querySelector(ControlMessage.metadata.tag);
    label = fixture.querySelector('label');
    await elementIsStable(element);
    await elementIsStable(message);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(ControlGroup.metadata.tag)).toBeDefined();
  });

  it('should provide a aria role of group to describe content', async () => {
    await elementIsStable(element);
    expect(element._internals.role).toBe('group');
  });

  it('should associate label to group', async () => {
    await elementIsStable(element);
    expect(element.getAttribute('aria-labelledby')).toBe(label.id);
  });

  it('should assign label to label slot', async () => {
    await elementIsStable(element);
    expect(label.slot).toBe('label');
  });

  it('should associate message to group', async () => {
    await elementIsStable(element);
    expect(element.getAttribute('aria-describedby')).toBe(message.id);
  });

  it('should assign no-label style hook if no visble control label was provided', async () => {
    label.remove();
    element.requestUpdate();
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('.no-label')).toBeTruthy();
  });

  it('should fall back to empty control collections when querySelectorAll is unavailable', async () => {
    Object.defineProperty(element, 'querySelectorAll', { value: undefined, configurable: true });

    expect(element.inputs).toEqual([]);

    element.requestUpdate();
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('.no-messages')).toBeTruthy();
  });
});

describe(`${ControlGroup.metadata.tag}: responsive layout`, () => {
  let fixture: HTMLElement;
  let element: ControlGroup;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control-group layout="horizontal" style="width: 650px; height: 150px">
        <label>label</label>
        <input type="text" />
      </nve-control-group>
    `);
    element = fixture.querySelector(ControlGroup.metadata.tag);
    await elementIsStable(element);
    await expect.poll(() => element.getAttribute('_effective-layout')).toBe('horizontal');
  });

  afterEach(() => removeFixture(fixture));

  async function resize(width: number, layout: ControlGroup['layout'] | null) {
    element.style.width = `${width}px`;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    // Wait for the real ResizeObserver and Lit's reflected styling hook.
    await expect.poll(() => element.getAttribute('_effective-layout')).toBe(layout);
    await elementIsStable(element);
  }

  it('should adapt presentation without changing the preferred layout', async () => {
    await resize(250, 'vertical');
    expect(element.layout).toBe('horizontal');
    expect(element.getAttribute('layout')).toBe('horizontal');
    expect(getComputedStyle(element.shadowRoot.querySelector('[internal-host]')).gridTemplateAreas).toBe(
      '"label label label" "input input input"'
    );
    await resize(650, 'horizontal');
    expect(getComputedStyle(element.shadowRoot.querySelector('[internal-host]')).gridTemplateAreas).toBe(
      '"label input input"'
    );
  });

  it('should use the default layout when the preferred layout is cleared', async () => {
    element.layout = undefined;
    await elementIsStable(element);
    expect(element.getAttribute('layout')).toBe('horizontal');
    expect(element.getAttribute('_effective-layout')).toBeNull();
    expect(getComputedStyle(element.shadowRoot.querySelector('[internal-host]')).gridTemplateAreas).toBe(
      '"label label label" "input input input"'
    );

    await resize(250, null);
    expect(getComputedStyle(element.shadowRoot.querySelector('[internal-host]')).gridTemplateAreas).toBe(
      '"label label label" "input input input"'
    );
  });

  it('should apply the preferred layout and resume resizing after reconnect', async () => {
    await resize(250, 'vertical');
    element.remove();
    element.style.width = '650px';
    fixture.append(element);
    element.layout = 'horizontal-inline';
    await elementIsStable(element);
    expect(element.getAttribute('_effective-layout')).toBe('horizontal-inline');
    expect(getComputedStyle(element.shadowRoot.querySelector('[internal-host]')).gridTemplateAreas).toBe(
      '"label input input"'
    );

    await resize(250, 'vertical');
    await resize(650, 'horizontal-inline');
  });

  it('should keep a vertical layout set through the property when widened', async () => {
    await resize(250, 'vertical');
    element.layout = 'vertical';
    await elementIsStable(element);
    expect(element.layout).toBe('vertical');
    await resize(650, 'vertical');
  });

  it('should keep a vertical layout set through the attribute when widened', async () => {
    await resize(250, 'vertical');
    element.setAttribute('layout', 'vertical');
    await elementIsStable(element);
    expect(element.layout).toBe('vertical');
    expect(element.getAttribute('layout')).toBe('vertical');
    await resize(650, 'vertical');
  });

  it('should apply a horizontal-inline layout set through the property when widened', async () => {
    await resize(250, 'vertical');
    element.layout = 'horizontal-inline';
    await elementIsStable(element);
    expect(element.layout).toBe('horizontal-inline');
    expect(element.getAttribute('_effective-layout')).toBe('vertical');
    await resize(650, 'horizontal-inline');
  });

  it('should apply a horizontal-inline layout set through the attribute when widened', async () => {
    await resize(250, 'vertical');
    element.setAttribute('layout', 'horizontal-inline');
    await elementIsStable(element);
    expect(element.layout).toBe('horizontal-inline');
    expect(element.getAttribute('layout')).toBe('horizontal-inline');
    expect(element.getAttribute('_effective-layout')).toBe('vertical');
    await resize(650, 'horizontal-inline');
  });
});
