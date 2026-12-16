// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, onTestFinished } from 'vitest';
import { cdp } from 'vitest/browser';

import { Drawer } from '@nvidia-elements/core/drawer';
import { IconButton } from '@nvidia-elements/core/icon-button';

import { createFixture, removeFixture, elementIsStable, untilEvent } from '@internals/testing';
import '@nvidia-elements/core/drawer/define.js';

describe(Drawer.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Drawer;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button popovertarget="drawer">Open drawer</button>
      <nve-drawer id="drawer">hello</nve-drawer>
    `);
    element = fixture.querySelector(Drawer.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(Drawer.metadata.tag)).toBeDefined();
  });

  it('should render close button when closable', async () => {
    expect(element.shadowRoot.querySelector<IconButton>(IconButton.metadata.tag).hidden).toBe(true);

    element.closable = true;
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector<IconButton>(IconButton.metadata.tag).hidden).toBe(false);
  });

  it('should use manual behavior when non-modal', async () => {
    expect(element.modal).toBe(undefined);
    expect(element.popoverType).toBe('manual');
    await elementIsStable(element);

    element.modal = true;
    await elementIsStable(element);
    expect(element.popoverType).toBe('auto');
  });

  // https://open-ui.org/components/popup.research.explainer#api-shape
  it('should use auto behavior when modal', async () => {
    element.modal = true;
    await elementIsStable(element);
    expect(element.popoverType).toBe('auto');
  });

  it('should use default to left position', async () => {
    await elementIsStable(element);
    expect(element.position).toBe('left');
  });

  it('should use default to anchor as document.body', async () => {
    await elementIsStable(element);
    expect(element.anchor).toBe(document.body);
  });

  it.runIf(CSS.supports('container-type', 'anchored')).each([
    ['left', -1, 0],
    ['right', 1, 0],
    ['top', 0, -1],
    ['bottom', 0, 1]
  ] as const)('should slide from and to the %s edge by its rendered size', async (position, horizontal, vertical) => {
    element.position = position;
    element.style.setProperty('--animation-duration', '1s');
    await elementIsStable(element);
    expect(element.getClientRects()).toHaveLength(0);

    element.showPopover();
    const opening = element
      .getAnimations()
      .find(animation => animation instanceof CSSTransition && animation.transitionProperty === 'translate')!;
    opening.pause();
    opening.currentTime = 0;
    const start = element.getBoundingClientRect();
    element.getAnimations().forEach(animation => animation.finish());
    const open = element.getBoundingClientRect();
    expect(start.x - open.x).toBeCloseTo(horizontal * open.width);
    expect(start.y - open.y).toBeCloseTo(vertical * open.height);

    element.hidePopover();
    expect(element.matches(':popover-open')).toBe(false);
    const closing = element
      .getAnimations()
      .find(animation => animation instanceof CSSTransition && animation.transitionProperty === 'translate')!;
    closing.pause();
    closing.currentTime = 500;
    const halfway = element.getBoundingClientRect();
    expect(halfway.x - open.x).toBeCloseTo((horizontal * open.width) / 2, 0);
    expect(halfway.y - open.y).toBeCloseTo((vertical * open.height) / 2, 0);
    element.getAnimations().forEach(animation => animation.finish());
    expect(element.getClientRects()).toHaveLength(0);
  });

  it('should open and close instantly with platform reduced motion', async () => {
    const session = cdp();
    await session.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
    });
    onTestFinished(async () => {
      await session.send('Emulation.setEmulatedMedia', { features: [] });
    });

    element.style.setProperty('--animation-duration', '1s');
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(true);
    expect(getComputedStyle(element).display).toBe('none');
    element.showPopover();
    expect(getComputedStyle(element).transitionDuration).toBe('0s');
    expect(element.getAnimations()).toHaveLength(0);
    expect(element.getClientRects()).toHaveLength(1);
    element.hidePopover();
    expect(element.getAnimations()).toHaveLength(0);
    expect(element.getClientRects()).toHaveLength(0);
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
    element.closable = true;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    expect(await open).toBeDefined();

    const close = untilEvent(element, 'close');
    element.hidePopover();
    expect(await close).toBeDefined();
  });

  it('should emit close event when close button clicked', async () => {
    element.closable = true;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    expect(await open).toBeDefined();

    const event = untilEvent(element, 'close');
    element.shadowRoot.querySelector<IconButton>(IconButton.metadata.tag).click();
    expect(await event).toBeDefined();
  });

  it('should create a ghost element placeholder when open and in inline mode', async () => {
    element.inline = true;
    await elementIsStable(element);

    const toggle = untilEvent(element, 'toggle');
    element.showPopover();
    expect(await toggle).toBeDefined();
    expect(document.body.querySelector('[nve-ghost]') as HTMLElement).toBeTruthy();
  });

  it('should remove a ghost element placeholder when closed', async () => {
    element.inline = true;
    await elementIsStable(element);

    const toggle = untilEvent(element, 'toggle');
    element.showPopover();
    expect(await toggle).toBeDefined();
    expect(document.body.querySelector('[nve-ghost]') as HTMLElement).toBeTruthy();

    const hide = untilEvent(element, 'toggle');
    element.hidePopover();
    expect(await hide).toBeDefined();
    expect(document.body.querySelector('[nve-ghost]') as HTMLElement).toBe(null);
  });

  it('should reflect position attribute to DOM when changed', async () => {
    expect(element.getAttribute('position')).toBe('left');
    element.position = 'right';
    await elementIsStable(element);
    expect(element.getAttribute('position')).toBe('right');
  });

  it.each(['right', 'bottom'] as const)('should position at the viewport %s edge', async position => {
    element.position = position;
    await elementIsStable(element);

    const open = untilEvent(element, 'open');
    element.showPopover();
    await open;
    await Promise.all(element.getAnimations().map(animation => animation.finished));

    const edge = position === 'right' ? 'right' : 'bottom';
    const viewportEdge = position === 'right' ? window.innerWidth : window.innerHeight;
    expect(element.getBoundingClientRect()[edge]).toBe(viewportEdge);
  });

  it('should size a side drawer to the dynamic viewport', async () => {
    expect(CSS.supports('height', '100dvh')).toBe(true);

    const viewport = document.createElement('div');
    viewport.style.height = '100dvh';
    const offset = document.createElement('div');
    offset.style.height = 'calc(100dvh - 20px)';
    document.body.append(viewport, offset);

    const open = untilEvent(element, 'open');
    element.showPopover();
    await open;
    await elementIsStable(element);

    expect(getComputedStyle(element).height).toBe(getComputedStyle(viewport).height);

    element.style.setProperty('--top', '20px');
    expect(getComputedStyle(element).height).toBe(getComputedStyle(offset).height);

    element.position = 'top';
    await elementIsStable(element);
    expect(getComputedStyle(element).height).not.toBe(getComputedStyle(viewport).height);

    viewport.remove();
    offset.remove();
  });

  it('should reflect modal attribute to DOM', async () => {
    expect(element.hasAttribute('modal')).toBe(false);
    element.modal = true;
    await elementIsStable(element);
    expect(element.hasAttribute('modal')).toBe(true);
  });

  it('should not be dismissible when closable is false', async () => {
    expect(element.closable).toBeFalsy();
    expect(element.popoverDismissible).toBe(false);

    element.closable = true;
    expect(element.popoverDismissible).toBe(true);
  });
});
