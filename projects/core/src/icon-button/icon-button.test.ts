// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { userEvent } from 'vitest/browser';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { Icon } from '@nvidia-elements/core/icon';
import '@nvidia-elements/core/icon-button/define.js';

/* eslint-disable @nvidia-elements/lint/no-missing-icon-name */

describe(IconButton.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: IconButton;
  let elementWithAnchor: IconButton;
  let elementWithCustomIcon: IconButton;
  let anchor: HTMLAnchorElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-icon-button></nve-icon-button>
      <nve-icon-button icon-name="link">
        <a href="#icon-button-link-target" aria-label="Documentation"></a>
      </nve-icon-button>
      <nve-icon-button>
        <span>🎉</span>
      </nve-icon-button>
      <div id="icon-button-link-target">Documentation</div>
    `);
    element = fixture.querySelectorAll<IconButton>(IconButton.metadata.tag)[0];
    elementWithAnchor = fixture.querySelectorAll<IconButton>(IconButton.metadata.tag)[1];
    elementWithCustomIcon = fixture.querySelectorAll<IconButton>(IconButton.metadata.tag)[2];
    anchor = fixture.querySelector('[href]');
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(IconButton.metadata.tag)).toBeDefined();
  });

  it('should provide a aria role of button', async () => {
    await elementIsStable(element);
    expect(element._internals.role).toBe('button');
  });

  it('should use aria-hidden to semantically hide the SVG in favor of the host element role', async () => {
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('[internal-host]').getAttribute('aria-hidden')).toBe('true');
    expect(element.shadowRoot.querySelector(Icon.metadata.tag).getAttribute('aria-hidden')).toBe('true');
  });

  it('should have a default interaction unset', () => {
    expect(element.interaction).eq(undefined);
  });

  it('should update "name" on child nve-icon when "icon" is updated on parent', async () => {
    expect(element.iconName).eq(undefined);
    element.iconName = 'cancel';
    await elementIsStable(element);

    expect(element.iconName).toBe('cancel');
    element.iconName = 'cancel';
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector<Icon>(Icon.metadata.tag).name).toBe('cancel');
  });

  it('should leave icon appearance unset by default', async () => {
    await elementIsStable(element);

    expect(element.appearance).toBeUndefined();
    expect(element.hasAttribute('appearance')).toBe(false);
    expect(element.shadowRoot.querySelector<Icon>(Icon.metadata.tag).appearance).toBeUndefined();
  });

  it('should pass appearance changes to the child icon without reflecting them', async () => {
    await elementIsStable(element);
    const icon = element.shadowRoot.querySelector<Icon>(Icon.metadata.tag);

    for (const appearance of ['solid', 'outline', undefined] as const) {
      element.appearance = appearance;
      await elementIsStable(element);

      expect(icon.appearance).toBe(appearance);
      expect(element.hasAttribute('appearance')).toBe(false);
    }
  });

  it('should pass appearance attribute changes and removal to the child icon', async () => {
    await elementIsStable(element);
    const icon = element.shadowRoot.querySelector<Icon>(Icon.metadata.tag);

    for (const appearance of ['solid', 'outline']) {
      element.setAttribute('appearance', appearance);
      await elementIsStable(element);

      expect(element.appearance).toBe(appearance);
      expect(icon.appearance).toBe(appearance);
    }

    element.removeAttribute('appearance');
    await elementIsStable(element);

    expect(element.appearance).toBeNull();
    expect(icon.appearance).toBeNull();
  });

  it('should give a slotted anchor sole interactive semantics', async () => {
    await elementIsStable(elementWithAnchor);

    expect(anchor.assignedSlot?.name).toBe('anchor');
    expect(elementWithAnchor.matches(':state(anchor)')).toBe(true);
    expect(elementWithAnchor.readOnly).toBe(true);
    expect(elementWithAnchor._internals.role).toBe('none');
    expect(elementWithAnchor.tabIndex).toBe(-1);
  });

  it('should tab directly to the slotted link and then to the next control', async () => {
    await Promise.all([element, elementWithAnchor, elementWithCustomIcon].map(elementIsStable));
    element.focus();

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(anchor);

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(elementWithCustomIcon);
  });

  it('should navigate to the slotted link destination on Enter', async ({ onTestFinished }) => {
    const originalUrl = location.href;
    onTestFinished(() => history.replaceState(history.state, '', originalUrl));
    await elementIsStable(elementWithAnchor);
    anchor.focus();

    await userEvent.keyboard('{Enter}');

    await expect.poll(() => location.hash).toBe(anchor.hash);
  });

  it('should cancel activation of the slotted link when disabled', async () => {
    await elementIsStable(elementWithAnchor);
    elementWithAnchor.disabled = true;
    await elementIsStable(elementWithAnchor);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });

    expect(anchor.dispatchEvent(click)).toBe(false);
  });

  it('should allow custom icon to be slotted', async () => {
    await elementIsStable(elementWithAnchor);
    expect(elementWithCustomIcon.shadowRoot.querySelector<HTMLSlotElement>('slot').assignedElements()[0]).toBe(
      fixture.querySelector('span')
    );
  });

  it('should reflect direction attribute to DOM and pass to child icon', async () => {
    await elementIsStable(element);
    expect(element.hasAttribute('direction')).toBe(false);

    element.direction = 'up';
    await elementIsStable(element);
    expect(element.getAttribute('direction')).toBe('up');
    expect(element.shadowRoot.querySelector<Icon>(Icon.metadata.tag).direction).toBe('up');
  });

  it('should reflect size attribute to DOM and pass to child icon', async () => {
    await elementIsStable(element);
    expect(element.hasAttribute('size')).toBe(false);

    element.size = 'sm';
    await elementIsStable(element);
    expect(element.getAttribute('size')).toBe('sm');
    expect(element.shadowRoot.querySelector<Icon>(Icon.metadata.tag).size).toBe('sm');
  });

  it('should support a 24px size while retaining the small icon dimensions', async () => {
    element.size = 'sm';
    await elementIsStable(element);
    const icon = element.shadowRoot.querySelector<Icon>(Icon.metadata.tag);
    await elementIsStable(icon);
    const smallIcon = icon.getBoundingClientRect();
    const host = element.shadowRoot.querySelector<HTMLElement>('[internal-host]');

    element.size = 'xs';
    await elementIsStable(element);
    await elementIsStable(icon);

    expect(element.getAttribute('size')).toBe('xs');
    expect(host.getBoundingClientRect().width).toBe(24);
    expect(host.getBoundingClientRect().height).toBe(24);
    expect(icon.size).toBe('sm');
    expect(icon.getBoundingClientRect().width).toBe(smallIcon.width);
    expect(icon.getBoundingClientRect().height).toBe(smallIcon.height);

    element.size = undefined;
    await elementIsStable(element);
    await elementIsStable(icon);
    expect(host.getBoundingClientRect().width).toBe(32);
    expect(host.getBoundingClientRect().height).toBe(32);
    expect(icon.hasAttribute('size')).toBe(false);
  });
});
