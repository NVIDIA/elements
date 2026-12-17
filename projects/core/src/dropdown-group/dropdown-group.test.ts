// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { Dropdown } from '@nvidia-elements/core/dropdown';
import { DropdownGroup } from '@nvidia-elements/core/dropdown-group';
import type { Button } from '@nvidia-elements/core/button';
import type { MenuItem } from '@nvidia-elements/core/menu';

import { createFixture, removeFixture, elementIsStable, untilEvent } from '@internals/testing';
import '@nvidia-elements/core/dropdown-group/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/menu/define.js';
import '@nvidia-elements/core/input/define.js';

describe(DropdownGroup.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  it.skipIf(!('initialize' in CustomElementRegistry.prototype))(
    'should capture a late-upgraded member’s mode only while it belongs to the group',
    async () => {
      fixture = await createFixture(html`<div></div>`);
      const registry = new CustomElementRegistry();
      registry.define('nve-dropdown-group', class extends DropdownGroup {});
      const root = fixture.attachShadow({ mode: 'open', customElementRegistry: registry });
      root.innerHTML = `
        <nve-dropdown-group>
          <nve-dropdown id="attribute" popover-type="hint" hidden></nve-dropdown>
          <nve-dropdown id="property" hidden></nve-dropdown>
          <nve-dropdown id="moved" popover-type="hint" hidden></nve-dropdown>
        </nve-dropdown-group>
      `;
      const group = root.querySelector('nve-dropdown-group');
      const attribute = root.querySelector<Dropdown>('#attribute');
      const property = root.querySelector<Dropdown>('#property');
      const moved = root.querySelector<Dropdown>('#moved');
      property.popoverType = 'hint';
      await elementIsStable(group);
      root.append(moved);

      registry.define('nve-dropdown', class extends Dropdown {});
      await expect
        .poll(() => [attribute.popover, property.popover, moved.popover])
        .toEqual(['manual', 'manual', 'hint']);

      root.append(attribute, property);
      await expect.poll(() => [attribute.popover, property.popover]).toEqual(['hint', 'hint']);
    }
  );

  it('should restore the configured mode of an already-upgraded member', async () => {
    fixture = await createFixture(html`<nve-dropdown-group></nve-dropdown-group>`);
    const group = fixture.querySelector('nve-dropdown-group');
    const dropdown = document.createElement('nve-dropdown');
    dropdown.popoverType = 'hint';
    dropdown.hidden = true;
    fixture.append(dropdown);
    await elementIsStable(dropdown);

    group.append(dropdown);
    await expect.poll(() => dropdown.popover).toBe('manual');
    fixture.append(dropdown);
    await expect.poll(() => dropdown.popover).toBe('hint');
  });

  describe('cascading menus', () => {
    let element: DropdownGroup;
    let dropdown: HTMLElement;
    let trigger: MenuItem;
    let childItem: HTMLElement;

    beforeEach(async () => {
      fixture = await createFixture(html`
        <nve-button popovertarget="outer-menu">Actions</nve-button>
        <nve-dropdown-group>
          <nve-dropdown id="outer-menu">
            <nve-menu>
              <nve-menu-item popovertarget="secondary-menu"><span>Move</span></nve-menu-item>
            </nve-menu>
          </nve-dropdown>
          <nve-dropdown id="secondary-menu" position="right">
            <nve-menu>
              <nve-menu-item disabled>Unavailable</nve-menu-item>
              <nve-menu-item>Left</nve-menu-item>
            </nve-menu>
          </nve-dropdown>
        </nve-dropdown-group>
      `);
      element = fixture.querySelector('nve-dropdown-group');
      dropdown = fixture.querySelector('#secondary-menu');
      trigger = element.querySelector('nve-menu-item');
      childItem = dropdown.querySelector('nve-menu-item:not([disabled])');
      await elementIsStable(element);
      const outer = fixture.querySelector('nve-dropdown');
      const opened = untilEvent(outer, 'open');
      outer.showPopover({ source: fixture.querySelector('nve-button') });
      await opened;
    });

    it('should configure assigned dropdowns as manual popovers', () => {
      element.querySelectorAll('nve-dropdown').forEach(assignedDropdown => {
        expect(assignedDropdown.popoverType).toBe('manual');
      });
    });

    describe('keyboard navigation', () => {
      it.each([
        { direction: 'ltr', openKey: 'ArrowRight', closeKey: 'ArrowLeft' },
        { direction: 'rtl', openKey: 'ArrowLeft', closeKey: 'ArrowRight' }
      ])('should open and close a submenu in $direction layouts', async ({ direction, openKey, closeKey }) => {
        element.dir = direction;
        const opened = untilEvent(dropdown, 'open');
        trigger.querySelector('span').dispatchEvent(
          new KeyboardEvent('keydown', {
            code: openKey,
            bubbles: true,
            composed: true
          })
        );
        await opened;
        expect(dropdown.matches(':popover-open')).toBe(true);
        expect(document.activeElement).toBe(childItem);

        const closed = untilEvent(dropdown, 'close');
        childItem.dispatchEvent(new KeyboardEvent('keydown', { code: closeKey, bubbles: true, composed: true }));
        await closed;
        expect(dropdown.matches(':popover-open')).toBe(false);
        expect(document.activeElement).toBe(trigger);
        expect(fixture.querySelector('#outer-menu').matches(':popover-open')).toBe(true);
      });

      it('should ignore disabled submenu triggers', () => {
        trigger.setAttribute('disabled', '');
        trigger.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, composed: true }));
        expect(dropdown.matches(':popover-open')).toBe(false);
      });

      it('should handle nested label origins without propagating submenu arrows', async () => {
        const label = document.createElement('span');
        const root = label.attachShadow({ mode: 'open' });
        root.innerHTML = '<span>Move</span>';
        trigger.append(label);
        const openKey = new KeyboardEvent('keydown', {
          code: 'ArrowRight',
          bubbles: true,
          composed: true,
          cancelable: true
        });
        const escaped: Event[] = [];
        fixture.addEventListener('keydown', event => escaped.push(event));
        const opened = untilEvent(dropdown, 'open');
        root.querySelector('span').dispatchEvent(openKey);
        await opened;
        expect(openKey.defaultPrevented).toBe(true);
        expect(escaped).toHaveLength(0);

        const childLabel = document.createElement('span');
        childItem.append(childLabel);
        const closed = untilEvent(dropdown, 'close');
        childLabel.dispatchEvent(
          new KeyboardEvent('keydown', {
            code: 'ArrowLeft',
            bubbles: true,
            composed: true,
            cancelable: true
          })
        );
        await closed;
        expect(document.activeElement).toBe(trigger);
        expect(escaped).toHaveLength(0);
      });

      it('should resolve a target assigned through the invoker property', async () => {
        trigger.removeAttribute('popovertarget');
        trigger.popoverTargetElement = dropdown;
        const opened = untilEvent(dropdown, 'open');
        trigger.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, composed: true }));
        await opened;
        expect(document.activeElement).toBe(childItem);
      });

      it('should remove closed cascading menus from layout without closing the parent', async () => {
        const parent = fixture.querySelector('nve-dropdown#outer-menu');
        const child = dropdown;
        await elementIsStable(parent);
        await elementIsStable(child);
        expect(child.getClientRects()).toHaveLength(0);
        expect(document.activeElement).toBe(parent.querySelector('nve-menu-item'));
        const childOpened = untilEvent(child, 'open');
        parent.querySelector('nve-menu-item').dispatchEvent(
          new KeyboardEvent('keydown', {
            code: 'ArrowRight',
            bubbles: true
          })
        );
        await childOpened;
        expect(document.activeElement).toBe(childItem);
        expect(parent.getClientRects()).toHaveLength(1);
        expect(child.getClientRects()).toHaveLength(1);
        childItem.dispatchEvent(
          new KeyboardEvent('keydown', {
            code: 'ArrowLeft',
            bubbles: true
          })
        );
        await elementIsStable(child);
        await expect.poll(() => child.getClientRects().length).toBe(0);
        expect(parent.matches(':popover-open')).toBe(true);
        expect(parent.getClientRects()).toHaveLength(1);
        element.close();
        await elementIsStable(parent);
        await expect.poll(() => parent.getClientRects().length).toBe(0);
      });
    });

    describe('focus restoration', () => {
      it('should return focus to the root invoker when the parent closes', async () => {
        const parent = fixture.querySelector<Dropdown>('nve-dropdown#outer-menu');
        const closed = untilEvent(parent, 'close');
        parent.hidePopover();
        await closed;
        expect(document.activeElement).toBe(fixture.querySelector('nve-button'));
      });

      it('should restore focus after click opening and keyboard closing', async () => {
        const opened = untilEvent(dropdown, 'open');
        trigger.click();
        await opened;
        const closed = untilEvent(dropdown, 'close');
        childItem.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true, composed: true }));
        await closed;
        expect(document.activeElement).toBe(trigger);
      });

      it('should replace the saved invoker on each opening', async () => {
        const other = document.createElement('button');
        fixture.append(other);
        for (const source of [trigger, other]) {
          const opened = untilEvent(dropdown, 'open');
          dropdown.showPopover({ source });
          await opened;
          const closed = untilEvent(dropdown, 'close');
          dropdown.hidePopover();
          await closed;
          expect(document.activeElement).toBe(source);
        }
      });

      it('should restore the root after opening a cascade in the same turn', async () => {
        const parent = fixture.querySelector<Dropdown>('nve-dropdown#outer-menu');
        const button = fixture.querySelector('nve-button');
        const parentClosed = untilEvent(parent, 'close');
        parent.hidePopover();
        await parentClosed;
        const opened = [untilEvent(parent, 'open'), untilEvent(dropdown, 'open')];
        parent.showPopover({ source: button });
        dropdown.showPopover({ source: trigger });
        await Promise.all(opened);
        const closed = [untilEvent(parent, 'close'), untilEvent(dropdown, 'close')];
        element.close();
        await Promise.all(closed);
        expect(document.activeElement).toBe(button);
      });

      it('should restore the replacement root invoker after the previous root closes', async () => {
        const previous = fixture.querySelector<Dropdown>('nve-dropdown#outer-menu');
        const replacementInvoker = document.createElement('button');
        fixture.append(replacementInvoker);

        const opened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: replacementInvoker });
        await opened;
        expect(previous.matches(':popover-open')).toBe(true);

        const closed = untilEvent(previous, 'close');
        previous.hidePopover();
        await closed;
        element.close();

        expect(document.activeElement).toBe(replacementInvoker);
      });

      it.each(['root', 'group'])('should capture the root opener again after closing the %s', async scope => {
        const parent = fixture.querySelector<Dropdown>('nve-dropdown#outer-menu');
        const closed = untilEvent(parent, 'close');
        if (scope === 'root') {
          parent.hidePopover();
        } else {
          element.close();
        }
        await closed;
        const source = document.createElement('button');
        fixture.append(source);
        const opened = untilEvent(parent, 'open');
        parent.showPopover({ source });
        await opened;
        const childOpened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await childOpened;
        const dismissed = [untilEvent(parent, 'close'), untilEvent(dropdown, 'close')];
        element.close();
        await Promise.all(dismissed);
        expect(document.activeElement).toBe(source);
      });

      it('should preserve outside focus when dismissing the group by pointer', async () => {
        const outside = document.createElement('button');
        fixture.append(outside);
        const opened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await opened;
        outside.focus();
        const closed = untilEvent(dropdown, 'close');
        outside.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: -100, clientY: -100 }));
        await closed;
        expect(document.activeElement).toBe(outside);
      });

      it.each(['submenu', 'cascade'])('should preserve focus moved after hiding the %s', async scope => {
        const outside = document.createElement('button');
        fixture.append(outside);
        const opened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await opened;
        const closed = untilEvent(dropdown, 'close');
        if (scope === 'cascade') {
          element.close();
        } else {
          dropdown.hidePopover();
        }
        outside.focus();
        await closed;
        expect(document.activeElement).toBe(outside);
      });
      it('should preserve focus moved by application code while the cascade is hiding', async () => {
        const outside = document.createElement('button');
        fixture.append(outside);
        const opened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await opened;
        const parent = fixture.querySelector('nve-dropdown#outer-menu');
        parent.addEventListener(
          'beforetoggle',
          event => {
            if (event.newState === 'closed') outside.focus();
          },
          { once: true }
        );
        const closed = untilEvent(dropdown, 'close');
        element.close();
        await closed;
        expect(document.activeElement).toBe(outside);
      });
    });

    describe('deeper cascades', () => {
      let deepest: HTMLElement;
      let deepestItem: HTMLElement;

      beforeEach(async () => {
        deepest = document.createElement('nve-dropdown');
        deepest.id = 'deepest-menu';
        deepest.append(dropdown.querySelector('nve-menu').cloneNode(true));
        childItem.setAttribute('popovertarget', deepest.id);
        element.append(deepest);
        await elementIsStable(deepest);
        const childOpened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await childOpened;
        const deepestOpened = untilEvent(deepest, 'open');
        deepest.showPopover({ source: childItem });
        await deepestOpened;
        deepestItem = deepest.querySelector('nve-menu-item:not([disabled])');
      });

      it('should return to the immediate parent on a backward arrow', async () => {
        const closed = untilEvent(deepest, 'close');
        deepestItem.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true, composed: true }));
        await closed;
        expect(document.activeElement).toBe(childItem);
        expect(dropdown.matches(':popover-open')).toBe(true);
      });

      it('should close descendant dropdowns before their parents', () => {
        const root = fixture.querySelector('nve-dropdown#outer-menu');
        const closing: Element[] = [];
        for (const item of [root, dropdown, deepest]) {
          item.addEventListener('beforetoggle', () => closing.push(item), { once: true });
        }

        element.close();

        expect(closing).toEqual([deepest, dropdown, root]);
      });

      it.each(['Escape', 'close'])('should return to the root invoker after %s', async action => {
        const dropdowns = element.querySelectorAll('nve-dropdown');
        const closed = Array.from(dropdowns, item => untilEvent(item, 'close'));
        if (action === 'Escape') {
          deepestItem.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, composed: true }));
        } else {
          element.close();
        }
        await Promise.all(closed);
        dropdowns.forEach(item => expect(item.matches(':popover-open')).toBe(false));
        expect(document.activeElement).toBe(fixture.querySelector('nve-button'));
      });
    });

    describe('dismissal', () => {
      beforeEach(async () => {
        const opened = untilEvent(dropdown, 'open');
        dropdown.showPopover({ source: trigger });
        await opened;
      });

      it('should close the cascade when the pointer is outside every dropdown', async () => {
        const closed = untilEvent(dropdown, 'close');
        document.dispatchEvent(new PointerEvent('pointerup', { clientX: -100, clientY: -100 }));
        await closed;
        expect(dropdown.matches(':popover-open')).toBe(false);
        expect(fixture.querySelector('#outer-menu').matches(':popover-open')).toBe(false);
      });

      it('should dismiss the root at the viewport origin when its submenu is closed', async () => {
        const childClosed = untilEvent(dropdown, 'close');
        dropdown.hidePopover();
        await childClosed;
        await expect.poll(() => dropdown.getClientRects().length).toBe(0);
        const parent = fixture.querySelector('nve-dropdown#outer-menu');
        const bounds = parent.getBoundingClientRect();
        expect(bounds.left > 0 || bounds.top > 0).toBe(true);
        document.dispatchEvent(new PointerEvent('pointerup', { clientX: 0, clientY: 0 }));
        await expect.poll(() => parent.matches(':popover-open')).toBe(false);
      });

      it('should keep the cascade open when the pointer is inside a dropdown', () => {
        const parent = fixture.querySelector('nve-dropdown#outer-menu');
        const bounds = parent.getBoundingClientRect();
        parent.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            clientX: bounds.x + bounds.width / 2,
            clientY: bounds.y + bounds.height / 2
          })
        );
        expect(parent.matches(':popover-open')).toBe(true);
        expect(dropdown.matches(':popover-open')).toBe(true);
      });

      it.each(['Escape', 'close'])('should return to the external invoker after cascade %s', async action => {
        const closed = untilEvent(dropdown, 'close');
        const parent = fixture.querySelector('nve-dropdown#outer-menu');
        const parentClosed = untilEvent(parent, 'close');
        expect(document.activeElement).toBe(childItem);
        if (action === 'Escape') {
          childItem.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, composed: true }));
        } else {
          element.close();
        }
        await closed;
        expect(dropdown.matches(':popover-open')).toBe(false);
        expect(fixture.querySelector('#outer-menu').matches(':popover-open')).toBe(false);
        await parentClosed;
        expect(document.activeElement).toBe(fixture.querySelector('nve-button'));
      });
    });

    describe('ownership', () => {
      it('should ignore dropdown targets outside the group', async () => {
        const outsideFixture = await createFixture(html`
          <nve-button popovertarget="outside-menu">Outside actions</nve-button>
          <nve-dropdown id="outside-menu">Other content</nve-dropdown>
        `);
        fixture.append(outsideFixture);
        const outside = outsideFixture.querySelector('nve-dropdown');
        await elementIsStable(outside);
        trigger.popoverTargetElement = outside;
        const key = new KeyboardEvent('keydown', {
          code: 'ArrowRight',
          bubbles: true,
          composed: true,
          cancelable: true
        });
        trigger.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
        expect(outside.matches(':popover-open')).toBe(false);
        expect(dropdown.matches(':popover-open')).toBe(false);
      });

      it('should navigate to the current dropdown after replacement with the same id', async () => {
        const replacement = document.createElement('nve-dropdown');
        replacement.id = dropdown.id;
        replacement.append(dropdown.querySelector('nve-menu').cloneNode(true));
        dropdown.replaceWith(replacement);
        await elementIsStable(replacement);
        await elementIsStable(element);
        const opened = untilEvent(replacement, 'open');
        trigger.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, composed: true }));
        await opened;
        const item = replacement.querySelector('nve-menu-item:not([disabled])');
        expect(replacement.matches(':popover-open')).toBe(true);
        expect(dropdown.matches(':popover-open')).toBe(false);
        expect(document.activeElement).toBe(item);
        const closed = untilEvent(replacement, 'close');
        item.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true, composed: true }));
        await closed;
        expect(document.activeElement).toBe(trigger);
      });

      it('should ignore keyboard events from an independently managed nested dropdown', async () => {
        const nestedFixture = await createFixture(html`
          <nve-button popovertarget="independent-menu">Independent actions</nve-button>
          <nve-dropdown id="independent-menu" .popoverType=${'manual'}>
            <nve-menu><nve-menu-item popovertarget="secondary-menu">Nested action</nve-menu-item></nve-menu>
          </nve-dropdown>
        `);
        const outer = fixture.querySelector('#outer-menu');
        outer.append(nestedFixture);
        const nested = nestedFixture.querySelector('nve-dropdown');
        await elementIsStable(nested);
        const opened = untilEvent(nested, 'open');
        nested.showPopover({ source: nestedFixture.querySelector('nve-button') });
        await opened;
        const item = nested.querySelector('nve-menu-item');
        item.focus();
        expect(document.activeElement).toBe(item);
        for (const code of ['ArrowRight', 'ArrowLeft', 'Escape']) {
          const key = new KeyboardEvent('keydown', { code, bubbles: true, composed: true, cancelable: true });
          item.dispatchEvent(key);
          expect(key.defaultPrevented).toBe(false);
          expect(nested.matches(':popover-open')).toBe(true);
          expect(outer.matches(':popover-open')).toBe(true);
          expect(dropdown.matches(':popover-open')).toBe(false);
        }
      });

      describe('nested groups', () => {
        let outer: HTMLElement;
        let nestedGroup: DropdownGroup;
        let nested: HTMLElement;
        let nestedTrigger: Button;

        beforeEach(async () => {
          const nestedFixture = await createFixture(html`
            <nve-button popovertarget="nested-menu" interestfor="nested-menu">Nested actions</nve-button>
            <nve-dropdown-group>
              <nve-dropdown id="nested-menu">
                <nve-menu><nve-menu-item>Nested action</nve-menu-item></nve-menu>
              </nve-dropdown>
            </nve-dropdown-group>
          `);
          outer = fixture.querySelector('#outer-menu');
          outer.append(nestedFixture);
          nestedGroup = nestedFixture.querySelector('nve-dropdown-group');
          nested = nestedFixture.querySelector('nve-dropdown');
          nestedTrigger = nestedFixture.querySelector('nve-button');
          await elementIsStable(nested);
          const opened = untilEvent(nested, 'open');
          nested.showPopover({ source: trigger });
          await opened;
        });

        it.each(['item', 'group'])('should isolate Escape from the nested %s', async origin => {
          const target = origin === 'item' ? nested.querySelector('nve-menu-item') : nestedGroup;
          const closed = untilEvent(nested, 'close');
          target.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, composed: true }));
          await closed;
          expect(nested.matches(':popover-open')).toBe(false);
          expect(outer.matches(':popover-open')).toBe(true);
          expect(document.activeElement).toBe(trigger);
        });

        it('should dismiss descendants and keep them closed when the parent reopens', async () => {
          const nestedClosed = untilEvent(nested, 'close');
          const outerClosed = untilEvent(outer, 'toggle');
          element.close();
          await Promise.all([nestedClosed, outerClosed]);
          expect(nested.matches(':popover-open')).toBe(false);
          expect(document.activeElement).toBe(fixture.querySelector('nve-button'));

          const reopened = untilEvent(outer, 'open');
          outer.showPopover({ source: fixture.querySelector('nve-button') });
          await reopened;
          expect(nested.matches(':popover-open')).toBe(false);
        });

        it('should close nested cascades before their containing dropdown', async () => {
          const submenu = document.createElement('nve-dropdown');
          submenu.hidden = true;
          nestedGroup.append(submenu);
          await elementIsStable(submenu);
          const opened = untilEvent(submenu, 'open');
          submenu.showPopover({ source: nested.querySelector('nve-menu-item') });
          await opened;

          const closing: HTMLElement[] = [];
          for (const item of [outer, nested, submenu]) {
            item.addEventListener('beforetoggle', () => closing.push(item), { once: true });
          }

          element.close();

          expect(closing).toEqual([submenu, nested, outer]);
        });

        it('should cancel a pending nested preview when the parent group closes', async () => {
          let nestedClosed = untilEvent(nested, 'close');
          nested.hidePopover();
          await nestedClosed;
          const enter = () => nestedTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
          const opened = untilEvent(nested, 'open');
          enter();
          await opened;
          expect(nested.matches(':popover-open')).toBe(true);

          nestedClosed = untilEvent(nested, 'close');
          nested.hidePopover();
          await nestedClosed;
          enter();
          element.close();
          outer.showPopover({ source: fixture.querySelector('nve-button') });

          await new Promise(resolve => setTimeout(resolve, 200));
          expect(outer.matches(':popover-open')).toBe(true);
          expect(nested.matches(':popover-open')).toBe(false);
        });

        it('should reject a nested preview when its containing dropdown closes during the delay', async () => {
          const nestedClosed = untilEvent(nested, 'close');
          nested.hidePopover();
          await nestedClosed;
          const preview = vi.fn();
          nested.addEventListener('interest', preview);
          nestedTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
          outer.hidePopover();

          await new Promise(resolve => setTimeout(resolve, 200));
          expect(nested.matches(':popover-open')).toBe(false);
          expect(preview).not.toHaveBeenCalled();
        });

        it('should dismiss an active preview in a contained group when its member closes', async () => {
          const nestedClosed = untilEvent(nested, 'close');
          nested.hidePopover();
          await nestedClosed;
          const previewOpened = untilEvent(nested, 'open');
          nestedTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
          await previewOpened;

          const unrelated = document.createElement('nve-dropdown-group');
          const unrelatedDropdown = document.createElement('nve-dropdown');
          unrelatedDropdown.hidden = true;
          unrelated.append(unrelatedDropdown);
          fixture.append(unrelated);
          await elementIsStable(unrelatedDropdown);
          unrelatedDropdown.showPopover({ source: fixture.querySelector('nve-button') });

          const outerClosed = untilEvent(outer, 'close');
          outer.hidePopover();
          expect(nested.matches(':popover-open')).toBe(false);
          await outerClosed;
          expect(unrelatedDropdown.matches(':popover-open')).toBe(true);
        });

        it('should cancel a contained group’s pending preview even when the member reopens', async () => {
          const nestedClosed = untilEvent(nested, 'close');
          nested.hidePopover();
          await nestedClosed;
          nestedTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));

          outer.hidePopover();
          outer.showPopover({ source: fixture.querySelector('nve-button') });

          await new Promise(resolve => setTimeout(resolve, 200));
          expect(outer.matches(':popover-open')).toBe(true);
          expect(nested.matches(':popover-open')).toBe(false);
        });
      });
    });
  });

  describe('interactive dropdown content', () => {
    let dropdown: HTMLElement;
    let details: HTMLElement;

    beforeEach(async () => {
      fixture = await createFixture(html`
        <nve-button popovertarget="controls">Controls</nve-button>
        <nve-dropdown-group>
          <nve-dropdown id="controls">
            <nve-button>Action</nve-button>
            <nve-input><input aria-label="Value" /></nve-input>
            <nve-button popovertarget="details">Details</nve-button>
          </nve-dropdown>
          <nve-dropdown id="details">
            <nve-button>Confirm</nve-button>
          </nve-dropdown>
        </nve-dropdown-group>
      `);
      const group = fixture.querySelector('nve-dropdown-group');
      dropdown = fixture.querySelector('#controls');
      details = fixture.querySelector('#details');
      await elementIsStable(group);
      await elementIsStable(fixture.querySelector('nve-input'));
      const opened = untilEvent(dropdown, 'open');
      dropdown.showPopover({ source: fixture.querySelector('nve-button') });
      await opened;
    });

    it.each([
      { name: 'button', selector: 'nve-button:not([popovertarget])' },
      { name: 'input', selector: 'input' }
    ])('should leave arrow events and focus with the $name', ({ selector }) => {
      const control = dropdown.querySelector<HTMLElement>(selector);
      control.focus();
      expect(document.activeElement).toBe(control);
      const escaped: Event[] = [];
      fixture.addEventListener('keydown', event => escaped.push(event));
      for (const code of ['ArrowRight', 'ArrowLeft']) {
        const key = new KeyboardEvent('keydown', { code, bubbles: true, composed: true, cancelable: true });
        control.dispatchEvent(key);
        expect(key.defaultPrevented).toBe(false);
        expect(dropdown.matches(':popover-open')).toBe(true);
        expect(details.matches(':popover-open')).toBe(false);
        expect(document.activeElement).toBe(control);
      }
      expect(escaped).toHaveLength(2);
    });

    it('should honor a focused button invoker outside a menu', async () => {
      const button = dropdown.querySelector<Button>('nve-button[popovertarget]');
      button.focus();
      expect(document.activeElement).toBe(button);
      const opened = untilEvent(details, 'open');
      button.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, composed: true }));
      await opened;
      expect(details.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(details.querySelector('nve-button'));
    });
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

    it('should release the original document’s pointer and Escape listeners on adoption', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      const removed = vi.spyOn(document, 'removeEventListener');
      try {
        document.implementation.createHTMLDocument().adoptNode(group);
        expect(removed.mock.calls.some(([type]) => type === 'pointerup')).toBe(true);
        expect(removed.mock.calls.some(([type]) => type === 'keydown')).toBe(true);
        const escape = new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true });
        outside.dispatchEvent(escape);
        expect(escape.defaultPrevented).toBe(false);
      } finally {
        removed.mockRestore();
        fixture.append(group);
      }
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

    it('should commit a preview and restore focus to a different explicit show invoker', async () => {
      const alternative = document.createElement('nve-button');
      alternative.popoverTargetElement = parent;
      alternative.popoverTargetAction = 'show';
      fixture.append(alternative);
      await elementIsStable(alternative);

      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      alternative.click();
      expect(document.activeElement).toBe(childTrigger);
      await userEvent.hover(outside);
      await new Promise(resolve => setTimeout(resolve, 350));
      expect(parent.matches(':popover-open')).toBe(true);
      group.close();
      expect(document.activeElement).toBe(alternative);
    });

    it('should let a different toggle invoker close an open preview', async () => {
      const alternative = document.createElement('nve-button');
      alternative.popoverTargetElement = parent;
      fixture.append(alternative);
      await elementIsStable(alternative);

      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      alternative.click();
      expect(parent.matches(':popover-open')).toBe(false);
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

    it('should keep an explicit reopening and use its new opener when the preview expires', async () => {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;

      parent.addEventListener(
        'loseinterest',
        () => {
          parent.hidePopover();
          parent.showPopover({ source: outside });
        },
        { once: true }
      );
      const expired = untilEvent(parent, 'loseinterest');
      const toggled = untilEvent<ToggleEvent>(parent, 'toggle');
      await userEvent.hover(outside);
      await expired;

      expect(parent.matches(':popover-open')).toBe(true);
      expect((await toggled).newState).toBe('open');
      await userEvent.click(outside);
      expect(parent.matches(':popover-open')).toBe(true);
    });

    it('should restore the root invoker when the root closes with focus in its submenu preview', async () => {
      const rootOpened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await rootOpened;
      const childOpened = untilEvent(child, 'open');
      await userEvent.hover(childTrigger);
      await childOpened;
      const item = fixture.querySelector<HTMLElement>('#pdf');
      item.focus();
      expect(document.activeElement).toBe(item);

      const closed = untilEvent(parent, 'close');
      parent.hidePopover();
      await closed;

      expect(child.matches(':popover-open')).toBe(false);
      expect(document.activeElement).toBe(rootTrigger);
    });

    it('should cancel a preview when an interest listener closes the group', async () => {
      parent.addEventListener('interest', () => group.close(), { once: true });
      const interest = untilEvent(parent, 'interest');
      await userEvent.hover(rootTrigger);
      await interest;

      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should cancel an opening preview when its beforetoggle listener closes the group', async () => {
      const siblingOpened = untilEvent(sibling, 'open');
      sibling.showPopover({ source: outside });
      await siblingOpened;
      outside.focus();

      parent.addEventListener('beforetoggle', () => group.close(), { once: true });
      const attempt = untilEvent(parent, 'beforetoggle');
      const siblingClosed = untilEvent(sibling, 'close');
      await userEvent.hover(rootTrigger);
      await Promise.all([attempt, siblingClosed]);

      expect(parent.matches(':popover-open')).toBe(false);
      expect(sibling.matches(':popover-open')).toBe(false);
      const escape = new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true });
      outside.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);
    });

    it('should keep a dropdown closed when an interest listener moves it out of the group', () => {
      const opening = vi.fn();
      const moveDropdown = vi.fn(() => fixture.append(parent));
      parent.addEventListener('beforetoggle', opening);
      parent.addEventListener('interest', moveDropdown, { once: true });

      vi.useFakeTimers();
      try {
        rootTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        vi.advanceTimersByTime(160);
      } finally {
        vi.useRealTimers();
      }

      expect(moveDropdown).toHaveBeenCalledOnce();
      expect(parent.parentElement).toBe(fixture);
      expect(opening).not.toHaveBeenCalled();
    });

    it('should keep a submenu closed when an interest listener closes its parent', async () => {
      const opened = untilEvent(parent, 'open');
      rootTrigger.click();
      await opened;
      child.addEventListener('interest', () => parent.hidePopover(), { once: true });
      const interest = untilEvent(child, 'interest');
      await userEvent.hover(childTrigger);
      await interest;

      expect(child.matches(':popover-open')).toBe(false);
    });

    it('should release preview state when opening throws', () => {
      const show = vi.spyOn(parent, 'showPopover').mockImplementation(() => {
        throw new DOMException('Unable to show popover', 'InvalidStateError');
      });
      vi.useFakeTimers();
      try {
        rootTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        expect(() => vi.advanceTimersByTime(160)).toThrow('Unable to show popover');
      } finally {
        vi.useRealTimers();
        show.mockRestore();
      }

      const escape = new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true });
      outside.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);
      expect(parent.inert).toBe(true);
      expect(parent.matches(':popover-open')).toBe(false);
    });

    it('should skip opening when an interest listener removes the popover attribute', () => {
      const show = vi.spyOn(parent, 'showPopover');
      parent.addEventListener('interest', () => parent.removeAttribute('popover'), { once: true });
      vi.useFakeTimers();
      try {
        rootTrigger.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        vi.advanceTimersByTime(160);
        expect(show).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
        show.mockRestore();
      }
    });

    async function deferDismissalWithFocus(canceled: boolean) {
      const opened = untilEvent(parent, 'open');
      await userEvent.hover(rootTrigger);
      await opened;
      const loseInterest = vi.fn((event: Event) => {
        childTrigger.focus();
        if (canceled) event.preventDefault();
      });
      parent.addEventListener('loseinterest', loseInterest);
      const expired = untilEvent(parent, 'loseinterest');
      await userEvent.hover(outside);
      await expired;

      expect(parent.matches(':popover-open')).toBe(true);
      expect(document.activeElement).toBe(childTrigger);

      return loseInterest;
    }

    it('should dismiss a preview when focus leaves after a permitted loseinterest', async () => {
      const loseInterest = await deferDismissalWithFocus(false);
      outside.focus();
      await expect.poll(() => parent.matches(':popover-open')).toBe(false);
      expect(loseInterest).toHaveBeenCalledOnce();
    });

    it('should keep a preview open when loseinterest is canceled and focus leaves', async () => {
      const loseInterest = await deferDismissalWithFocus(true);
      outside.focus();
      await new Promise(resolve => setTimeout(resolve, 350));

      expect(parent.matches(':popover-open')).toBe(true);
      expect(loseInterest).toHaveBeenCalledOnce();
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

    for (const eventType of ['interest', 'beforetoggle']) {
      it(`should keep the current submenu when ${eventType} cancels its replacement`, async () => {
        const rootOpened = untilEvent(parent, 'open');
        rootTrigger.click();
        await rootOpened;
        const childOpened = untilEvent(child, 'open');
        childTrigger.click();
        await childOpened;
        childTrigger.focus();

        sibling.addEventListener(eventType, event => event.preventDefault(), { once: true });
        const attempt = untilEvent(sibling, eventType);
        await userEvent.hover(siblingTrigger);
        await attempt;

        expect(child.matches(':popover-open')).toBe(true);
        expect(sibling.matches(':popover-open')).toBe(false);
      });
    }

    for (const eventType of ['interest', 'beforetoggle']) {
      it(`should abandon a replacement preview when ${eventType} focuses the current submenu`, async () => {
        const rootOpened = untilEvent(parent, 'open');
        rootTrigger.click();
        await rootOpened;
        const childOpened = untilEvent(child, 'open');
        childTrigger.click();
        await childOpened;
        childTrigger.focus();

        const item = fixture.querySelector<HTMLElement>('#pdf');
        const focusChild = vi.fn(() => item.focus());
        sibling.addEventListener(eventType, focusChild, { once: true });
        const attempt = untilEvent(sibling, eventType);
        await userEvent.hover(siblingTrigger);
        await attempt;

        expect(child.matches(':popover-open')).toBe(true);
        expect(sibling.matches(':popover-open')).toBe(false);
        expect(document.activeElement).toBe(item);

        outside.focus();
        await new Promise(resolve => setTimeout(resolve, 350));
        expect(sibling.matches(':popover-open')).toBe(false);
        expect(focusChild).toHaveBeenCalledOnce();
      });
    }

    for (const activation of ['arrow', 'action', 'command']) {
      it(`should keep the current preview when ${activation} activation of its replacement is canceled`, async () => {
        if (activation !== 'action') {
          siblingTrigger.removeAttribute('popovertarget');
          siblingTrigger.setAttribute('commandfor', sibling.id);
          siblingTrigger.setAttribute('command', 'show-popover');
          await elementIsStable(siblingTrigger);
        }

        const rootOpened = untilEvent(parent, 'open');
        rootTrigger.click();
        await rootOpened;
        const childOpened = untilEvent(child, 'open');
        await userEvent.hover(childTrigger);
        await childOpened;
        const activate = () => {
          siblingTrigger.focus();
          if (activation === 'arrow') {
            siblingTrigger.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true }));
          } else {
            siblingTrigger.click();
          }
        };

        sibling.addEventListener('beforetoggle', event => event.preventDefault(), { once: true });
        activate();
        expect(child.matches(':popover-open')).toBe(true);
        expect(sibling.matches(':popover-open')).toBe(false);

        const opened = untilEvent(sibling, 'open');
        activate();
        await opened;
        expect(child.matches(':popover-open')).toBe(false);
        expect(sibling.matches(':popover-open')).toBe(true);
      });
    }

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
