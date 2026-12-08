// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, removeFixture, elementIsStable, untilEvent, emulateClick } from '@internals/testing';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { Dropdown } from '@nvidia-elements/core/dropdown';
import '@nvidia-elements/core/dropdown/define.js';

describe(Dropdown.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Dropdown;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-dropdown>hello</nve-dropdown>
    `);
    element = fixture.querySelector(Dropdown.metadata.tag);
    await new Promise(r => requestAnimationFrame(r));
    element.hidePopover();
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(Dropdown.metadata.tag)).toBeDefined();
  });

  it('should reflect modal state', async () => {
    await elementIsStable(element);
    expect(element.modal).toBe(true);
    expect(element.hasAttribute('modal')).toBe(true);
  });

  it('should render close button when closable', async () => {
    expect(element.shadowRoot.querySelector(IconButton.metadata.tag)).toBe(null);
    element.closable = true;
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector(IconButton.metadata.tag).tagName.toLocaleLowerCase()).toBe(
      IconButton.metadata.tag
    );
  });

  it('should render arrow when set', async () => {
    expect(element.shadowRoot.querySelector('.arrow')).toBe(null);
    element.arrow = true;
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('.arrow').tagName).toBe('DIV');
  });

  // https://open-ui.org/components/popup.research.explainer#api-shape
  it('should default to auto behavior', async () => {
    await elementIsStable(element);
    expect(element.popoverType).toBe('auto');
  });

  it('should default to positioning on the bottom of an anchor', async () => {
    await elementIsStable(element);
    expect(element.position).toBe('bottom');
  });

  it('should apply an aria-label to the close button', async () => {
    element.closable = true;
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector(IconButton.metadata.tag).ariaLabel).toBe('close');
  });

  it('should emit open event when showPopover is called', async () => {
    element.closable = true;
    await elementIsStable(element);

    const event = untilEvent(element, 'open');
    element.showPopover();
    expect(await event).toBeDefined();
  });

  it('should emit close event when hidePopover is called', async () => {
    element.hidePopover();
    element.closable = true;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    expect(await open).toBeDefined();

    const close = untilEvent(element, 'close');
    element.hidePopover();
    expect(await close).toBeDefined();
  });

  it('should close on outside click (light dismiss)', async () => {
    element.closable = true;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    await open;
    expect(element.matches(':popover-open')).toBe(true);

    const close = untilEvent(element, 'close');
    element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: -10, clientY: -10 }));
    element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: -10, clientY: -10 }));
    await close;
    expect(element.matches(':popover-open')).toBe(false);
    await expect.poll(() => element.getClientRects().length).toBe(0);
  });

  it('should emit close event when close button clicked', async () => {
    element.closable = true;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    expect(await open).toBeDefined();

    const event = untilEvent(element, 'close');
    emulateClick(element.shadowRoot.querySelector<IconButton>(IconButton.metadata.tag));
    expect(await event).toBeDefined();
  });
});

describe(`${Dropdown.metadata.tag} - native visibility`, () => {
  let fixture: HTMLElement;
  let element: Dropdown;
  let trigger: HTMLButtonElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button popovertarget="dropdown">Open</button>
      <nve-dropdown id="dropdown" .modal=${false}><button>Item</button></nve-dropdown>
    `);
    element = fixture.querySelector(Dropdown.metadata.tag);
    trigger = fixture.querySelector('button');
    await elementIsStable(element);
  });

  afterEach(() => removeFixture(fixture));

  it('should restore focus and remove layout after native trigger activation', async () => {
    expect(element.getClientRects()).toHaveLength(0);
    trigger.focus();
    const open = untilEvent(element, 'open');
    trigger.click();
    await open;
    expect(element.getClientRects()).toHaveLength(1);
    element.querySelector('button').focus();
    expect(document.activeElement).toBe(element.querySelector('button'));
    const close = untilEvent(element, 'close');
    element.hidePopover();
    await close;
    await expect.poll(() => element.getClientRects().length).toBe(0);
    expect(document.activeElement).toBe(trigger);
  });

  it('should dismiss the dropdown and deliver the click to an outside control', async () => {
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    Object.assign(outside.style, { position: 'fixed', insetBlockEnd: '1rem', insetInlineStart: '1rem' });
    fixture.append(outside);
    element.modal = true;
    await elementIsStable(element);

    const opened = untilEvent(element, 'open');
    await userEvent.click(trigger);
    await opened;

    const { x, y, width, height } = outside.getBoundingClientRect();
    expect(document.elementFromPoint(x + width / 2, y + height / 2)).toBe(outside);

    const clicked = untilEvent(outside, 'click');
    const closed = untilEvent(element, 'close');
    await userEvent.click(outside);
    await Promise.all([clicked, closed]);
    expect(element.matches(':popover-open')).toBe(false);
  });
});
