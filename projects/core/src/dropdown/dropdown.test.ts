// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Dropdown } from '@nvidia-elements/core/dropdown';
import { IconButton } from '@nvidia-elements/core/icon-button';

import { createFixture, removeFixture, elementIsStable, untilEvent, emulateClick } from '@internals/testing';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/menu/define.js';

describe(Dropdown.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Dropdown;

  beforeEach(async () => {
    fixture = await createFixture(html` <nve-dropdown>hello</nve-dropdown> `);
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

  async function expectOutsideClickDismissal(type: 'auto' | 'manual') {
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    Object.assign(outside.style, { position: 'fixed', insetBlockEnd: '1rem', insetInlineStart: '1rem' });
    fixture.append(outside);
    element.modal = true;
    element.popoverType = type;
    await elementIsStable(element);

    const opened = untilEvent(element, 'open');
    await userEvent.click(trigger);
    await opened;
    expect(element.popover).toBe(type);

    const { x, y, width, height } = outside.getBoundingClientRect();
    expect(document.elementFromPoint(x + width / 2, y + height / 2)).toBe(outside);

    const clicked = untilEvent(outside, 'click');
    await userEvent.click(outside);
    await clicked;
    await expect.poll(() => element.matches(':popover-open')).toBe(false);
  }

  it('should dismiss an auto dropdown and deliver the outside click', async () => {
    await expectOutsideClickDismissal('auto');
  });

  it('should dismiss a manual dropdown and deliver the outside click', async () => {
    await expectOutsideClickDismissal('manual');
  });

  it('should keep a manual dropdown open when clicking its overflowed content', async () => {
    const overflowed = element.querySelector('button');
    Object.assign(overflowed.style, { position: 'absolute', insetInlineStart: 'calc(100% + 1rem)' });
    element.modal = true;
    element.popoverType = 'manual';
    await elementIsStable(element);

    const opened = untilEvent(element, 'open');
    await userEvent.click(trigger);
    await opened;
    expect(overflowed.getBoundingClientRect().left).toBeGreaterThan(element.getBoundingClientRect().right);
    await userEvent.click(overflowed);
    expect(element.matches(':popover-open')).toBe(true);
  });

  it('should let a native invoker toggle a manual dropdown inside a closed shadow root', async () => {
    const host = document.createElement('div');
    host.style.minBlockSize = '160px';
    // eslint-disable-next-line wc/no-closed-shadow-root -- Exercise native event retargeting at a closed shadow boundary.
    const root = host.attachShadow({ mode: 'closed' });
    fixture.append(host);
    root.append(trigger, element);
    element.modal = true;
    element.popoverType = 'manual';
    await elementIsStable(element);

    const button = trigger.getBoundingClientRect();
    const box = host.getBoundingClientRect();
    const position = { x: button.x - box.x + button.width / 2, y: button.y - box.y + button.height / 2 };
    const opened = untilEvent(element, 'open');
    await userEvent.click(host, { position });
    await opened;
    const toggledClosed = untilEvent(element, 'close');
    await userEvent.click(host, { position });
    expect(element.matches(':popover-open')).toBe(false);
    await toggledClosed;

    const reopened = untilEvent(element, 'open');
    await userEvent.click(host, { position });
    await reopened;

    const overflowed = element.querySelector('button');
    Object.assign(overflowed.style, { position: 'absolute', insetInlineStart: 'calc(100% + 1rem)' });
    const overflowBounds = overflowed.getBoundingClientRect();
    expect(overflowBounds.left).toBeGreaterThan(element.getBoundingClientRect().right);
    await userEvent.click(host, {
      position: {
        x: overflowBounds.x - box.x + overflowBounds.width / 2,
        y: overflowBounds.y - box.y + overflowBounds.height / 2
      }
    });
    expect(element.matches(':popover-open')).toBe(true);

    const outside = document.createElement('button');
    outside.textContent = 'Outside the shadow root';
    fixture.append(outside);
    const closed = untilEvent(element, 'close');
    await userEvent.click(outside);
    await closed;
    expect(element.matches(':popover-open')).toBe(false);
  });
});

describe(`${Dropdown.metadata.tag} interest`, () => {
  let fixture: HTMLElement;
  let dropdown: Dropdown;
  let outside: HTMLButtonElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button id="outside" style="position: fixed; inset-block-end: 1rem">Outside</button>
      <button
        id="native"
        interestfor="preview"
        popovertarget="preview"
        popovertargetaction="show"
        style="interest-delay: 50ms 200ms"
        >Native actions</button
      >
      <nve-button
        id="elements"
        interestfor="preview"
        popovertarget="preview"
        popovertargetaction="show"
        style="interest-delay: 50ms 200ms">
        Elements actions
      </nve-button>
      <nve-dropdown id="preview" style="interest-delay-start: 50ms">
        <nve-menu><nve-menu-item>Rename</nve-menu-item></nve-menu>
      </nve-dropdown>
    `);
    dropdown = fixture.querySelector('nve-dropdown');
    outside = fixture.querySelector('#outside');
    await elementIsStable(dropdown);
    await userEvent.hover(outside);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should follow native interest while moving from the invoker into the dropdown', async () => {
    outside.focus();
    const opened = untilEvent(dropdown, 'open');
    await userEvent.hover(fixture.querySelector('#native'));
    await opened;

    expect(dropdown.popover).toBe('auto');
    expect(document.activeElement).toBe(outside);

    await userEvent.hover(fixture.querySelector('nve-menu-item'));
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(dropdown.matches(':popover-open')).toBe(true);
    const closed = untilEvent(dropdown, 'close');
    await userEvent.hover(outside);
    await closed;
    expect(dropdown.matches(':popover-open')).toBe(false);
    expect(document.activeElement).toBe(outside);
  });

  it('should keep a native interest preview open after an explicit show action', async () => {
    const trigger = fixture.querySelector<HTMLButtonElement>('#native');
    const opened = untilEvent(dropdown, 'open');
    await userEvent.hover(trigger);
    await opened;
    await userEvent.click(trigger);

    await userEvent.hover(outside);
    await expect.poll(() => trigger.matches(':interest-source')).toBe(false);
    expect(dropdown.matches(':popover-open')).toBe(true);

    const closed = untilEvent(dropdown, 'close');
    await userEvent.keyboard('{Escape}');
    await closed;
    expect(dropdown.matches(':popover-open')).toBe(false);
  });

  it('should retain Elements interest while moving from the invoker into the dropdown', async () => {
    const trigger = fixture.querySelector<HTMLElement>('#elements');
    outside.focus();
    const opened: Promise<CustomEvent<{ trigger: Element | null }>> = untilEvent(dropdown, 'open');
    await userEvent.hover(trigger);
    expect((await opened).detail.trigger).toBe(trigger);
    expect(dropdown.popover).toBe('auto');
    expect(document.activeElement).toBe(outside);

    await userEvent.hover(fixture.querySelector('nve-menu-item'));
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(dropdown.matches(':popover-open')).toBe(true);

    const closed = untilEvent(dropdown, 'close');
    await userEvent.hover(outside);
    await closed;
    expect(dropdown.matches(':popover-open')).toBe(false);
  });

  it('should keep an Elements interest preview open after activation', async () => {
    const trigger = fixture.querySelector<HTMLElement>('#elements');
    const opened = untilEvent(dropdown, 'open');
    await userEvent.hover(trigger);
    await opened;
    const lost = untilEvent(dropdown, 'loseinterest');
    await userEvent.click(trigger);
    await userEvent.hover(outside);
    await lost;
    expect(dropdown.matches(':popover-open')).toBe(true);
  });

  it('should keep an Elements preview open after a show command', async () => {
    const trigger = fixture.querySelector<HTMLElement>('#elements');
    trigger.removeAttribute('popovertarget');
    trigger.setAttribute('commandfor', dropdown.id);
    trigger.setAttribute('command', 'show-popover');
    const opened = untilEvent(dropdown, 'open');
    await userEvent.hover(trigger);
    await opened;
    const lost = untilEvent(dropdown, 'loseinterest');
    await userEvent.click(trigger);

    await userEvent.hover(outside);
    await lost;
    expect(dropdown.matches(':popover-open')).toBe(true);
  });

  it('should let keyboard focus move from an Elements invoker into its preview', async () => {
    const preceding = fixture.querySelector<HTMLButtonElement>('#native');
    preceding.removeAttribute('interestfor');
    preceding.focus();
    const trigger = fixture.querySelector('nve-button');
    const item = dropdown.querySelector('nve-menu-item');
    const opened = untilEvent(dropdown, 'open');
    await userEvent.keyboard('{Tab}');
    await opened;
    expect(document.activeElement).toBe(trigger);

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(item);
    expect(dropdown.matches(':popover-open')).toBe(true);

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(trigger);
  });

  it('should close an Elements preview when the invoker toggles it', async () => {
    const trigger = fixture.querySelector<HTMLElement>('#elements');
    trigger.setAttribute('popovertargetaction', 'toggle');
    const opened = untilEvent(dropdown, 'open');
    await userEvent.hover(trigger);
    await opened;

    const closed = untilEvent(dropdown, 'close');
    await userEvent.click(trigger);
    await closed;
    expect(dropdown.matches(':popover-open')).toBe(false);
  });

  it('should let the browser handle a native toggle command once', async () => {
    const trigger = fixture.querySelector<HTMLButtonElement>('#native');
    trigger.removeAttribute('popovertarget');
    trigger.commandForElement = dropdown;
    trigger.command = 'toggle-popover';

    const opened = untilEvent(dropdown, 'open');
    trigger.click();
    await opened;
    const closed = untilEvent(dropdown, 'close');
    trigger.click();
    await closed;
    expect(dropdown.matches(':popover-open')).toBe(false);
  });
});
