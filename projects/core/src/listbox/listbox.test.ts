// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { Listbox } from '@nvidia-elements/core/listbox';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import '@nvidia-elements/core/listbox/define.js';

import '@nvidia-elements/themes/index.css';

describe.each([{ multiple: false }, { multiple: true }])(
  Listbox.metadata.tag + ' multiple=$multiple',
  ({ multiple }) => {
    let fixture: HTMLElement;
    let listbox: Listbox;
    let form: HTMLFormElement;
    let select: HTMLSelectElement;

    beforeEach(async () => {
      fixture = await createFixture(html`
        <form>
          <fieldset>
            <nve-listbox>
              <label>Run mode</label>
              <select name="mode" size="3" required ?multiple=${multiple}>
                <option value="standard" selected>Standard</option>
                <option value="unavailable" disabled>Unavailable</option>
                <option value="priority">Priority</option>
                <option value="hidden" hidden>Hidden option</option>
                <optgroup label="Hidden group" hidden>
                  <option value="hidden-group">Hidden group option</option>
                </optgroup>
              </select>
              <nve-control-message error="valueMissing">Choose a run mode.</nve-control-message>
            </nve-listbox>
          </fieldset>
          <button type="submit">Submit</button>
        </form>
      `);
      listbox = required(fixture.querySelector(Listbox.metadata.tag), 'Expected a listbox');
      form = required(fixture.querySelector('form'), 'Expected a form');
      select = required(fixture.querySelector('select'), 'Expected a native select');
      await elementIsStable(listbox);
    });

    afterEach(() => removeFixture(fixture));

    it('labels the native listbox and renders selectable cards', async () => {
      await expect.element(page.getByRole('listbox', { name: 'Run mode' })).toBeVisible();
      expect(fixture.querySelector('label')?.control).toBe(select);
      expect(getComputedStyle(select).appearance).toBe('base-select');
      expect(form.elements.namedItem('mode')).toBe(select);
    });

    it('applies the size exclusions only to single selection', () => {
      for (const size of ['', '0', '1']) {
        select.setAttribute('size', size);
        expect(getComputedStyle(select).appearance, `size=${JSON.stringify(size)}`).toBe(
          multiple ? 'base-select' : 'auto'
        );
      }
    });

    it('hides the option indicators and releases their space when requested', async () => {
      const standard = required(select.options[0], 'Expected the Standard option');
      const priority = required(select.options[2], 'Expected the Priority option');
      const paddingWithIndicator = getComputedStyle(standard).paddingInlineEnd;

      expect(listbox.noIndicator).toBe(false);
      expect(getComputedStyle(priority, '::before').display).toBe('block');
      expect(getComputedStyle(standard, '::checkmark').display).toBe('block');

      listbox.setAttribute('no-indicator', '');
      await elementIsStable(listbox);

      expect(listbox.noIndicator).toBe(true);
      expect(getComputedStyle(priority, '::before').display).toBe('none');
      expect(getComputedStyle(standard, '::before').display).toBe('none');
      expect(getComputedStyle(standard, '::checkmark').display).toBe('none');
      expect(getComputedStyle(standard).paddingInlineEnd).toBe(getComputedStyle(standard).paddingInlineStart);
      expect(getComputedStyle(standard).borderColor).not.toBe(getComputedStyle(priority).borderColor);
      await page.getByRole('option', { name: 'Priority' }).click();
      expect(new FormData(form).getAll('mode')).toContain('priority');

      listbox.noIndicator = false;
      await elementIsStable(listbox);

      expect(listbox.hasAttribute('no-indicator')).toBe(false);
      expect(getComputedStyle(priority, '::checkmark').display).toBe('block');
      expect(getComputedStyle(standard).paddingInlineEnd).toBe(paddingWithIndicator);
    });

    it('moves keyboard focus past disabled options and submits the selection', async () => {
      const input = vi.fn();
      const change = vi.fn();
      select.addEventListener('input', input);
      select.addEventListener('change', change);
      const standard = required(select.options[0], 'Expected the Standard option');
      const priority = required(select.options[2], 'Expected the Priority option');

      await expect.element(page.getByRole('option', { name: 'Standard', exact: true, selected: true })).toBeVisible();
      await userEvent.keyboard('{Tab}{ArrowDown}');
      expect(document.activeElement).toBe(priority);
      expect(standard.selected).toBe(true);
      expect(priority.selected).toBe(false);
      expect(getComputedStyle(priority).outlineStyle).toBe('solid');
      expect(getComputedStyle(standard).borderColor).not.toBe(getComputedStyle(priority).borderColor);
      await userEvent.keyboard(' ');

      expect(input).toHaveBeenCalledTimes(1);
      expect(change).toHaveBeenCalledTimes(1);
      expect(new FormData(form).getAll('mode')).toEqual(multiple ? ['standard', 'priority'] : ['priority']);
      form.reset();
      expect(new FormData(form).getAll('mode')).toEqual(['standard']);
    });

    it('changes the native selection when an option is clicked', async () => {
      await page.getByRole('option', { name: 'Priority' }).click();
      expect(Array.from(select.selectedOptions, option => option.value)).toContain('priority');
    });

    it('keeps hidden options and groups out of the card layout', () => {
      const hiddenOptions = Array.from(select.querySelectorAll('option[hidden], optgroup[hidden] option'));
      expect(hiddenOptions.map(option => option.getClientRects().length)).toEqual([0, 0]);
    });

    it('keeps the native field hidden when requested', () => {
      select.hidden = true;
      expect(select.getClientRects()).toHaveLength(0);
    });

    it('keeps native validation and disabled fieldset behavior', async () => {
      select.selectedIndex = -1;
      expect(form.checkValidity()).toBe(false);
      expect(select.validity.valueMissing).toBe(true);
      await elementIsStable(listbox);
      expect(fixture.querySelector('nve-control-message')?.hidden).toBe(false);

      form.reset();
      expect(form.checkValidity()).toBe(true);
      required(fixture.querySelector('fieldset'), 'Expected a fieldset').disabled = true;
      expect(select.matches(':disabled')).toBe(true);
      expect(new FormData(form).has('mode')).toBe(false);
    });
  }
);

describe('vertical-inline listbox layout', () => {
  let fixture: HTMLElement;
  let listbox: Listbox;
  let group: HTMLOptGroupElement;
  let front: HTMLOptionElement;
  let rear: HTMLOptionElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-listbox style="inline-size: 640px;" layout="vertical-inline">
        <label>Replay camera views</label>
        <select multiple>
          <optgroup label="Cameras">
            <option hidden>Unavailable camera</option>
            <option>Front camera</option>
            <option>Rear camera</option>
          </optgroup>
        </select>
      </nve-listbox>
    `);
    listbox = required(fixture.querySelector(Listbox.metadata.tag), 'Expected a listbox');
    group = required(fixture.querySelector('optgroup'), 'Expected a camera group');
    front = required(group.querySelector<HTMLOptionElement>('option:nth-child(2)'), 'Expected the front camera');
    rear = required(group.querySelector<HTMLOptionElement>('option:last-child'), 'Expected the rear camera');
    await elementIsStable(listbox);
  });

  afterEach(() => removeFixture(fixture));

  it('puts cards on the same row below the native group label', () => {
    const frontRect = front.getBoundingClientRect();
    const rearRect = rear.getBoundingClientRect();

    expect(frontRect.top).toBeGreaterThan(group.getBoundingClientRect().top);
    expect(frontRect.top).toBe(rearRect.top);
    expect(rearRect.left).toBeGreaterThan(frontRect.right);
  });

  it('wraps cards as the available width narrows', () => {
    listbox.style.inlineSize = '340px';

    const frontRect = front.getBoundingClientRect();
    const rearRect = rear.getBoundingClientRect();
    expect(rearRect.left).toBe(frontRect.left);
    expect(rearRect.top).toBeGreaterThan(frontRect.bottom);
  });

  it('keeps a consumer layout change when resized', async () => {
    const resized = new Promise<void>(resolve => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        resolve();
      });
      observer.observe(listbox);
    });
    listbox.layout = 'vertical';
    listbox.style.inlineSize = '600px';
    await resized;
    await elementIsStable(listbox);

    expect(getComputedStyle(group).display).toBe('flex');
    expect(rear.getBoundingClientRect().top).toBeGreaterThan(front.getBoundingClientRect().bottom);
  });
});
