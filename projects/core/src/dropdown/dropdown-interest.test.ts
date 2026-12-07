// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, elementIsStable, removeFixture, untilEvent } from '@internals/testing';
import { Dropdown } from '@nvidia-elements/core/dropdown';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/menu/define.js';

describe(`${Dropdown.metadata.tag} interest`, () => {
  let fixture: HTMLElement;
  let dropdown: Dropdown;
  let outside: HTMLButtonElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button id="outside" style="position: fixed; inset-block-end: 1rem">Outside</button>
      <button id="native" interestfor="preview" popovertarget="preview" popovertargetaction="show"
        style="interest-delay: 50ms 200ms">Native actions</button>
      <nve-button id="elements" interestfor="preview" popovertarget="preview" popovertargetaction="show"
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
    const closed = untilEvent(dropdown, 'close');
    await userEvent.hover(outside);
    await closed;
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
    const opened = untilEvent<CustomEvent<{ trigger: HTMLElement }>>(dropdown, 'open');
    await userEvent.hover(trigger);
    expect((await opened).detail.trigger).toBe(trigger);
    expect(dropdown.popover).toBe('auto');
    expect(document.activeElement).toBe(outside);

    await userEvent.hover(fixture.querySelector('nve-menu-item'));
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
