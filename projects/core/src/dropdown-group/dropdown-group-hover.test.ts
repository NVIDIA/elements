// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { createFixture, removeFixture, elementIsStable, untilEvent } from '@internals/testing';
import type { Button } from '@nvidia-elements/core/button';
import type { MenuItem } from '@nvidia-elements/core/menu';
import { DropdownGroup } from '@nvidia-elements/core/dropdown-group';
import '@nvidia-elements/core/dropdown-group/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/menu/define.js';

describe(DropdownGroup.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  describe('hover previews', () => {
    let group: DropdownGroup;
    let originalViewport: { width: number; height: number };
    let outside: HTMLButtonElement;
    let rootTrigger: Button;
    let parent: HTMLElement;
    let child: HTMLElement;
    let grandchild: HTMLElement;
    let sibling: HTMLElement;
    let childTrigger: MenuItem;
    let grandchildTrigger: MenuItem;
    let siblingTrigger: MenuItem;

    beforeEach(async () => {
      originalViewport = { width: window.innerWidth, height: window.innerHeight };
      await page.viewport(1024, 700);
      fixture = await createFixture(html`
        <button id="outside" style="position: fixed; inset-block-end: 1rem; inset-inline-start: 1rem">Outside</button>
        <nve-button id="root-trigger" interestfor="root-menu" popovertarget="root-menu">Actions</nve-button>
        <nve-dropdown-group>
          <nve-dropdown id="root-menu">
            <nve-menu>
              <nve-menu-item id="child-trigger" interestfor="child-menu" commandfor="child-menu" command="show-popover">
                Export
              </nve-menu-item>
              <nve-menu-item id="sibling-trigger" interestfor="sibling-menu" popovertarget="sibling-menu">
                Share
              </nve-menu-item>
            </nve-menu>
          </nve-dropdown>
          <nve-dropdown id="child-menu" position="right">
            <nve-menu>
              <nve-menu-item id="grandchild-trigger" interestfor="grandchild-menu" popovertarget="grandchild-menu">
                Image
              </nve-menu-item>
              <nve-menu-item id="pdf">PDF</nve-menu-item>
            </nve-menu>
          </nve-dropdown>
          <nve-dropdown id="grandchild-menu" position="right">
            <nve-menu><nve-menu-item id="png">PNG</nve-menu-item></nve-menu>
          </nve-dropdown>
          <nve-dropdown id="sibling-menu" position="right">
            <nve-menu><nve-menu-item>Send link</nve-menu-item></nve-menu>
          </nve-dropdown>
        </nve-dropdown-group>
      `);
      group = fixture.querySelector('nve-dropdown-group');
      outside = fixture.querySelector('#outside');
      rootTrigger = fixture.querySelector('#root-trigger');
      parent = fixture.querySelector('#root-menu');
      child = fixture.querySelector('#child-menu');
      grandchild = fixture.querySelector('#grandchild-menu');
      sibling = fixture.querySelector('#sibling-menu');
      childTrigger = fixture.querySelector('#child-trigger');
      grandchildTrigger = fixture.querySelector('#grandchild-trigger');
      siblingTrigger = fixture.querySelector('#sibling-trigger');
      await elementIsStable(group);
      await userEvent.hover(outside);
    });

    afterEach(async () => {
      await page.viewport(originalViewport.width, originalViewport.height);
    });

    it('should retain the branch while moving into the deepest submenu and dismiss on Escape', async () => {
      outside.focus();
      const rootOpened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;
      const thirdOpened = untilEvent(grandchild, 'open');
      await userEvent.hover(grandchildTrigger);
      await thirdOpened;
      await userEvent.hover(fixture.querySelector('#png'));
      await new Promise(resolve => setTimeout(resolve, 350));

      expect(group.querySelectorAll(':popover-open')).toHaveLength(3);
      expect(document.activeElement).toBe(outside);
      const closed = [parent, child, grandchild].map(dropdown => untilEvent(dropdown, 'close'));
      await userEvent.keyboard('{Escape}');
      await Promise.all(closed);
      expect(document.activeElement).toBe(outside);
    });

    it('should expire only the submenu branch the pointer left', async () => {
      const rootOpened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;
      const thirdOpened = untilEvent(grandchild, 'open');
      await userEvent.hover(grandchildTrigger);
      await thirdOpened;
      const closed = untilEvent(grandchild, 'close');
      await userEvent.hover(fixture.querySelector('#pdf'));
      await closed;

      expect(parent.matches(':popover-open')).toBe(true);
      expect(child.matches(':popover-open')).toBe(true);
      expect(grandchild.matches(':popover-open')).toBe(false);
    });

    it('should release Escape on removal and dismiss previews again after reconnection', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      group.remove();

      const escape = new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true });
      outside.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);

      fixture.append(group);
      await elementIsStable(group);
      await userEvent.hover(outside);
      const reopened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await reopened;

      const closed = untilEvent(parent, 'close');
      await userEvent.keyboard('{Escape}');
      await closed;
      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should preview a moved dropdown in its current group', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      const closed = untilEvent(parent, 'close');
      group.close();
      await closed;
      await userEvent.hover(outside);

      const nextGroup = document.createElement('nve-dropdown-group');
      nextGroup.append(parent);
      fixture.append(nextGroup);
      await elementIsStable(nextGroup);
      await elementIsStable(parent);

      const reopened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await reopened;

      group.close();
      expect(parent.matches(':popover-open')).toBe(true);
      nextGroup.close();
      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should release the invoker and restore native popover mode when a dropdown leaves the group', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      expect(rootTrigger._internals.ariaHasPopup).toBe('menu');
      expect(rootTrigger._internals.ariaExpanded).toBe('true');

      fixture.append(parent);
      await expect.poll(() => parent.popover).toBe('auto');
      expect(parent.matches(':popover-open')).toBe(false);
      expect(rootTrigger._internals.ariaHasPopup).toBe(null);
      expect(rootTrigger._internals.ariaExpanded).toBe(null);
    });

    it('should commit a command preview with the RTL submenu arrow and retain its ancestors', async () => {
      group.dir = 'rtl';
      child.setAttribute('position', 'left');
      childTrigger.interestForElement = child;
      const rootOpened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;

      childTrigger.focus();
      await userEvent.keyboard('{ArrowLeft}');
      expect(document.activeElement).toBe(grandchildTrigger);
      await userEvent.hover(outside);
      await new Promise(resolve => setTimeout(resolve, 350));
      expect(parent.matches(':popover-open')).toBe(true);
      expect(child.matches(':popover-open')).toBe(true);

      const closed = untilEvent(child, 'close');
      await userEvent.keyboard('{ArrowRight}');
      await closed;
      expect(document.activeElement).toBe(childTrigger);
    });

    it('should commit an external root preview without toggling it closed on click', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      await userEvent.click(rootTrigger);
      expect(parent.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(childTrigger);
      await userEvent.hover(outside);
      await new Promise(resolve => setTimeout(resolve, 350));
      expect(parent.matches(':popover-open')).toBe(true);
    });

    it('should consume a toggle command from an Elements invoker with an open preview', async () => {
      rootTrigger.removeAttribute('popovertarget');
      rootTrigger.setAttribute('commandfor', parent.id);
      rootTrigger.setAttribute('command', 'toggle-popover');
      await elementIsStable(rootTrigger);

      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      const command = untilEvent<CommandEvent>(parent, 'command');
      await userEvent.click(rootTrigger);

      expect((await command).defaultPrevented).toBe(true);
      expect(parent.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(childTrigger);
    });

    it('should let a native button toggle a dropdown with no preview', async () => {
      const trigger = document.createElement('button');
      trigger.textContent = 'Toggle menu';
      trigger.setAttribute('commandfor', parent.id);
      trigger.setAttribute('command', 'toggle-popover');
      fixture.prepend(trigger);

      const opened = untilEvent(parent, 'open');
      await userEvent.click(trigger);
      await opened;
      expect(parent.matches(':popover-open')).toBe(true);

      const closed = untilEvent(parent, 'close');
      await userEvent.click(trigger);
      await closed;
      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should commit a directly dispatched toggle and let a later dispatch close the dropdown', async () => {
      outside.focus();
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      const command = new CommandEvent('command', { command: 'toggle-popover', source: rootTrigger });
      const received = vi.fn();
      parent.addEventListener('command', received, { once: true });
      parent.dispatchEvent(command);
      expect(received).toHaveBeenCalledExactlyOnceWith(command);
      expect(parent.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(childTrigger);

      parent.dispatchEvent(command);
      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should cancel pending hover when a closed dropdown receives a hide command', () => {
      vi.useFakeTimers();
      try {
        rootTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        parent.dispatchEvent(new CommandEvent('command', { command: 'hide-popover', source: rootTrigger }));
        vi.advanceTimersByTime(160);
        expect(parent.matches(':popover-open')).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should focus an early activation and update invoker ARIA before dropdown events', async () => {
      const expanded: (string | null)[] = [];
      const recordExpanded = () => expanded.push(rootTrigger._internals.ariaExpanded);
      parent.addEventListener('open', recordExpanded, { once: true });
      parent.addEventListener('close', recordExpanded, { once: true });
      parent.addEventListener('beforetoggle', () => queueMicrotask(() => rootTrigger.click()), { once: true });

      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      expect(document.activeElement).toBe(childTrigger);

      const closed = untilEvent(parent, 'close');
      parent.hidePopover();
      await closed;
      expect(expanded).toEqual(['true', 'false']);
    });

    it('should switch sibling previews after the entrance and exit delays', async () => {
      const rootOpened = untilEvent(parent, 'open');
      rootTrigger.click();
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;
      const childClosed = untilEvent(child, 'close');
      const siblingOpened = untilEvent(sibling, 'open');
      await userEvent.hover(siblingTrigger);
      expect(child.matches(':popover-open')).toBe(true);
      await Promise.all([childClosed, siblingOpened]);
      expect(child.matches(':popover-open')).toBe(false);
      expect(sibling.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(childTrigger);
    });

    it('should keep a focused branch open until the user activates its sibling', async () => {
      const rootOpened = untilEvent(parent, 'open');
      rootTrigger.click();
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;
      fixture.querySelector<HTMLElement>('#pdf').focus();
      await userEvent.hover(siblingTrigger);
      await new Promise(resolve => setTimeout(resolve, 350));
      expect(child.matches(':popover-open')).toBe(true);
      expect(sibling.matches(':popover-open')).toBe(false);

      const siblingOpened = untilEvent(sibling, 'open');
      await userEvent.click(siblingTrigger);
      await siblingOpened;
      expect(child.matches(':popover-open')).toBe(false);
      expect(sibling.matches(':popover-open')).toBe(true);
    });
  });
});
