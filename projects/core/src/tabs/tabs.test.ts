// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, onTestFinished, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { getAnchorNames } from '@nvidia-elements/core/internal';
import { TabsItem, Tabs } from '@nvidia-elements/core/tabs';

import { createFixture, elementIsStable, emulateClick, removeFixture, untilEvent } from '@internals/testing';
import reducedMotionStyles from '@nvidia-elements/themes/reduced-motion.css?inline';
import '@nvidia-elements/core/tabs/define.js';

describe(Tabs.metadata.tag, () => {
  let fixture: HTMLElement;
  let parentElement: Tabs;
  let childElement: TabsItem;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item></nve-tabs-item>
      </nve-tabs>
    `);
    parentElement = fixture.querySelector(Tabs.metadata.tag);
    childElement = fixture.querySelector(TabsItem.metadata.tag);

    await elementIsStable(parentElement);
    await elementIsStable(childElement);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define parentElement', () => {
    expect(customElements.get(Tabs.metadata.tag)).toBeDefined();
  });

  it('should define childElement', () => {
    expect(customElements.get(TabsItem.metadata.tag)).toBeDefined();
  });

  it('should have correct a11y roles', async () => {
    expect(parentElement._internals.role).toBe('tablist');
    expect(childElement._internals.role).toBe('tab');
  });

  it('should reflect tab selection in aria-selected and custom state', async () => {
    expect(childElement._internals.ariaSelected).toBe('false');

    childElement.selected = true;
    await elementIsStable(childElement);
    expect(childElement._internals.ariaSelected).toBe('true');
    expect(childElement.matches(':state(selected)')).toBe(true);

    childElement.selected = false;
    await elementIsStable(childElement);
    expect(childElement._internals.ariaSelected).toBe('false');
    expect(childElement.matches(':state(selected)')).toBe(false);
  });

  it('should have a type default of button for the tab item', async () => {
    await elementIsStable(childElement);
    expect(childElement.type).toBe('button');
  });

  it('should paint the focused state with the highlight outline', async () => {
    childElement._internals.states.add('focused');
    await elementIsStable(childElement);
    const host = childElement.shadowRoot?.querySelector('[internal-host]');
    if (!(host instanceof HTMLElement)) throw new Error('Missing tab host.');
    const outline = getComputedStyle(host);
    expect(outline.outlineStyle).toBe('solid');
    expect(outline.outlineWidth).toBe('2px');
  });

  it('should have proper defaults on parent', () => {
    expect(parentElement.vertical).toBe(false);
    expect(parentElement.borderless).toBe(false);
    expect(parentElement.behaviorSelect).toBe(false);
  });

  it.each([
    [false, 'left'],
    [true, 'top']
  ] as const)('should configure indicator movement with vertical=%s', async (vertical, transitionProperty) => {
    parentElement.vertical = vertical;
    await elementIsStable(parentElement);

    expect(getComputedStyle(parentElement, '::after').transitionProperty).toBe(transitionProperty);

    fixture.style.setProperty('--nve-ref-animation-duration-150', '250ms');
    expect(getComputedStyle(parentElement, '::after').transitionDuration).toBe('0.25s');

    parentElement.style.setProperty('--indicator-animation-duration', '75ms');
    expect(getComputedStyle(parentElement, '::after').transitionDuration).toBe('0.075s');
  });

  it.each([false, true])('should allow immediate indicator movement with vertical=%s', async vertical => {
    parentElement.vertical = vertical;
    await elementIsStable(parentElement);

    parentElement.style.setProperty('--indicator-animation-duration', '0ms');
    expect(getComputedStyle(parentElement, '::after').transitionDuration).toBe('0s');
  });

  it.each([false, true])('should preserve reduced-motion timing with vertical=%s', async vertical => {
    const themeStyles = new CSSStyleSheet();
    themeStyles.replaceSync(reducedMotionStyles);
    document.adoptedStyleSheets.push(themeStyles);
    onTestFinished(() => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== themeStyles);
    });
    fixture.setAttribute('nve-theme', 'reduced-motion');
    parentElement.vertical = vertical;
    await elementIsStable(parentElement);

    expect(getComputedStyle(parentElement, '::after').transitionDuration).toBe('0s');
  });

  it('should handle behaviorSelect via clicking', async () => {
    expect(childElement.selected).toBe(false);
    parentElement.behaviorSelect = true;

    const event = untilEvent(childElement, 'click');
    emulateClick(childElement);
    expect(await event).toBeDefined();

    expect(childElement.selected).toBe(true);
  });

  it('should NOT handle behaviorSelect via clicking by default', async () => {
    expect(childElement.selected).toBe(false);

    const event = untilEvent(childElement, 'click');
    emulateClick(childElement);
    expect(await event).toBeDefined();

    expect(childElement.selected).toBe(false);
  });

  it('should set the correct aria-orientation based on the tab orientation', async () => {
    expect(parentElement.vertical).toBe(false);
    expect(parentElement._internals.ariaOrientation).toBe('horizontal');

    parentElement.vertical = true;
    await elementIsStable(parentElement);

    expect(parentElement.vertical).toBe(true);
    expect(parentElement._internals.ariaOrientation).toBe('vertical');
  });

  it('should set the correct keynav orientation', async () => {
    expect(parentElement.vertical).toBe(false);
    expect(parentElement.keynavListConfig.layout).toBe('horizontal');

    parentElement.vertical = true;
    await elementIsStable(parentElement);

    expect(parentElement.vertical).toBe(true);
    expect(parentElement.keynavListConfig.layout).toBe('vertical');
  });

  it('should add --selected anchor name when tab item is selected', async () => {
    document.body.appendChild(childElement);
    expect(childElement.selected).toBe(false);

    const initialAnchorNames = getAnchorNames(childElement);
    expect(initialAnchorNames).not.toContain('--selected');

    childElement.selected = true;
    await elementIsStable(childElement);

    const anchorNames = getAnchorNames(childElement);
    expect(anchorNames).toContain('--selected');

    childElement.remove();
  });

  it('should remove --selected anchor name when tab item is deselected', async () => {
    document.body.appendChild(childElement);
    childElement.selected = true;
    await elementIsStable(childElement);

    let anchorNames = getAnchorNames(childElement);
    expect(anchorNames).toContain('--selected');

    childElement.selected = false;
    await elementIsStable(childElement);

    anchorNames = getAnchorNames(childElement);
    expect(anchorNames).not.toContain('--selected');

    childElement.remove();
  });

  it('should toggle --selected anchor name when selected property changes multiple times', async () => {
    document.body.appendChild(childElement);
    expect(childElement.selected).toBe(false);

    childElement.selected = true;
    await elementIsStable(childElement);
    expect(getAnchorNames(childElement)).toContain('--selected');

    childElement.selected = false;
    await elementIsStable(childElement);
    expect(getAnchorNames(childElement)).not.toContain('--selected');

    childElement.selected = true;
    await elementIsStable(childElement);
    expect(getAnchorNames(childElement)).toContain('--selected');

    childElement.remove();
  });

  it('should preserve other anchor names when adding --selected', async () => {
    document.body.appendChild(childElement);
    childElement.style.anchorName = '--my-custom-anchor';

    childElement.selected = true;
    await elementIsStable(childElement);

    const anchorNames = getAnchorNames(childElement);
    expect(anchorNames).toContain('--selected');
    expect(anchorNames).toContain('--my-custom-anchor');

    childElement.remove();
  });

  it('should not select a disabled tab when behaviorSelect is true', async () => {
    parentElement.behaviorSelect = true;
    childElement.disabled = true;
    await elementIsStable(parentElement);
    await elementIsStable(childElement);

    expect(childElement.selected).toBe(false);
    emulateClick(childElement);
    await elementIsStable(childElement);
    expect(childElement.selected).toBe(false);
  });

  it('should preserve other anchor names when removing --selected', async () => {
    document.body.appendChild(childElement);
    childElement.style.anchorName = '--my-custom-anchor, --selected';
    childElement.selected = true;
    await elementIsStable(childElement);

    childElement.selected = false;
    await elementIsStable(childElement);

    const anchorNames = getAnchorNames(childElement);
    expect(anchorNames).not.toContain('--selected');
    expect(anchorNames).toContain('--my-custom-anchor');

    childElement.remove();
  });
});

describe(`${Tabs.metadata.tag} - multi tab selection`, () => {
  let fixture: HTMLElement;
  let tabs: Tabs;
  let tab1: TabsItem;
  let tab2: TabsItem;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-tabs behavior-select>
        <nve-tabs-item id="tab1">Tab 1</nve-tabs-item>
        <nve-tabs-item id="tab2">Tab 2</nve-tabs-item>
      </nve-tabs>
    `);
    tabs = fixture.querySelector(Tabs.metadata.tag);
    tab1 = fixture.querySelector<TabsItem>('#tab1');
    tab2 = fixture.querySelector<TabsItem>('#tab2');
    await elementIsStable(tabs);
    await elementIsStable(tab1);
    await elementIsStable(tab2);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should deselect other tabs when a new tab is selected', async () => {
    emulateClick(tab1);
    await elementIsStable(tabs);
    expect(tab1.selected).toBe(true);
    expect(tab2.selected).toBe(false);

    emulateClick(tab2);
    await elementIsStable(tabs);
    expect(tab1.selected).toBe(false);
    expect(tab2.selected).toBe(true);
  });

  it('should preserve roving tabindex after selection updates the tab items', async () => {
    await userEvent.click(tab1);
    await elementIsStable(tab1);
    await elementIsStable(tab2);
    expect(tab1.selected).toBe(true);
    expect(tab2.selected).toBe(false);
    expect(tab1.tabIndex).toBe(0);
    expect(tab2.tabIndex).toBe(-1);

    await userEvent.click(tab2);
    await elementIsStable(tab1);
    await elementIsStable(tab2);
    expect(tab1.selected).toBe(false);
    expect(tab2.selected).toBe(true);
    expect(tab1.tabIndex).toBe(-1);
    expect(tab2.tabIndex).toBe(0);
  });
});

describe(`${Tabs.metadata.tag} - initial focus`, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should initialize the selected tab as tabbable', async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item>Overview</nve-tabs-item>
        <nve-tabs-item selected>Details</nve-tabs-item>
        <nve-tabs-item>Settings</nve-tabs-item>
      </nve-tabs>
    `);
    const tabs = fixture.querySelector<Tabs>(Tabs.metadata.tag);
    const tabItems = fixture.querySelectorAll<TabsItem>(TabsItem.metadata.tag);
    await elementIsStable(tabs);

    expect(tabItems[0].tabIndex).toBe(-1);
    expect(tabItems[1].tabIndex).toBe(0);
    expect(tabItems[2].tabIndex).toBe(-1);
  });

  it('should initialize the first tab as tabbable when no tab is selected', async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item>Overview</nve-tabs-item>
        <nve-tabs-item>Details</nve-tabs-item>
        <nve-tabs-item>Settings</nve-tabs-item>
      </nve-tabs>
    `);
    const tabs = fixture.querySelector<Tabs>(Tabs.metadata.tag);
    const tabItems = fixture.querySelectorAll<TabsItem>(TabsItem.metadata.tag);
    await elementIsStable(tabs);

    expect(tabItems[0].tabIndex).toBe(0);
    expect(tabItems[1].tabIndex).toBe(-1);
    expect(tabItems[2].tabIndex).toBe(-1);
  });
});

describe(`${Tabs.metadata.tag} - dynamic tab order`, () => {
  let fixture: HTMLElement;

  afterEach(() => removeFixture(fixture));

  it('should prefer the focused tab during insertion without changing selection', async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item selected>Overview</nve-tabs-item>
        <nve-tabs-item>Details</nve-tabs-item>
        <nve-tabs-item>Settings</nve-tabs-item>
      </nve-tabs>
    `);
    const tabs = fixture.querySelector<Tabs>(Tabs.metadata.tag);
    const items = Array.from(tabs.querySelectorAll<TabsItem>(TabsItem.metadata.tag));
    await elementIsStable(tabs);
    items[0].selected = false;
    items[2].selected = true;
    await Promise.all(items.map(item => elementIsStable(item)));
    items[1].focus();
    expect(items.map(item => item.tabIndex)).toEqual([0, -1, -1]);

    const added = document.createElement('nve-tabs-item');
    tabs.append(added);
    await elementIsStable(added);
    await elementIsStable(tabs);

    expect([...items, added].map(item => item.tabIndex)).toEqual([-1, 0, -1, -1]);
    expect(items.map(item => item.selected)).toEqual([false, false, true]);
    expect(document.activeElement).toBe(items[1]);
  });
});

describe(`${TabsItem.metadata.tag} - decorative slots`, () => {
  let fixture: HTMLElement;

  afterEach(() => removeFixture(fixture));

  it('should retain decoration and rich labels in their supplied parents', async () => {
    fixture = await createFixture(html`
      <nve-tabs behavior-select>
        <nve-tabs-item>
          <span slot="prefix" aria-hidden="true">●</span>
          <strong>Experiment</strong>
          <span slot="suffix">3</span>
        </nve-tabs-item>
      </nve-tabs>
    `);
    const item = fixture.querySelector<TabsItem>('nve-tabs-item');
    await elementIsStable(item);

    expect(item.querySelector('strong').parentElement).toBe(item);
    expect(item.shadowRoot.querySelector<HTMLSlotElement>('slot[name="prefix"]').assignedElements()[0]).toBe(
      item.firstElementChild
    );
    expect(item.shadowRoot.querySelector<HTMLSlotElement>('slot[name="suffix"]').assignedElements()[0]).toBe(
      item.lastElementChild
    );
    expect(item.querySelector('strong').assignedSlot.name).toBe('');
  });

  it('should select the tab when its decoration is clicked', async () => {
    fixture = await createFixture(html`
      <nve-tabs behavior-select>
        <nve-tabs-item><span slot="prefix">●</span>Experiment</nve-tabs-item>
      </nve-tabs>
    `);
    const item = fixture.querySelector<TabsItem>('nve-tabs-item');
    await elementIsStable(item);
    emulateClick(item.querySelector('span'));
    expect(item.selected).toBe(true);
  });

  it('should detect a label anchor after the prefix slot', async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item><span slot="prefix">●</span><a href="#experiment">Experiment</a></nve-tabs-item>
      </nve-tabs>
    `);
    const item = fixture.querySelector<TabsItem>('nve-tabs-item');
    await elementIsStable(item);
    expect(item.readOnly).toBe(true);
    item.disabled = true;
    await elementIsStable(item);
    const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    item.querySelector('a').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('should activate the label anchor when its suffix decoration is clicked', async () => {
    fixture = await createFixture(html`
      <nve-tabs>
        <nve-tabs-item>
          <a href="#experiment">Experiment</a>
          <span slot="suffix" style="contain: layout; display: inline-block">3</span>
        </nve-tabs-item>
      </nve-tabs>
    `);
    const item = fixture.querySelector<TabsItem>('nve-tabs-item');
    await elementIsStable(item);
    const click = vi.fn((event: Event) => event.preventDefault());
    item.querySelector('a').addEventListener('click', click);
    const decoration = item.querySelector('span').getBoundingClientRect();
    const bounds = item.getBoundingClientRect();

    await userEvent.click(item, {
      position: {
        x: decoration.left - bounds.left + decoration.width / 2,
        y: decoration.top - bounds.top + decoration.height / 2
      }
    });

    expect(click).toHaveBeenCalledTimes(1);
  });
});
