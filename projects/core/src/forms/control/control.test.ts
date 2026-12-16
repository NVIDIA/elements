// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

import { Control, ControlMessage } from '@nvidia-elements/core/forms';

import { createFixture, removeFixture, elementIsStable, untilEvent } from '@internals/testing';
import '@nvidia-elements/core/forms/define.js';

describe(Control.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Control;
  let label: HTMLLabelElement;
  let input: HTMLInputElement;
  let datalist: HTMLDataListElement;
  let message: ControlMessage;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control>
        <label>label</label>
        <input type="text" />
        <nve-control-message></nve-control-message>
        <datalist>
          <option value="1">one</option>
          <option value="2">two</option>
        </datalist>
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    label = fixture.querySelector('label');
    input = fixture.querySelector('input');
    datalist = fixture.querySelector('datalist');
    message = fixture.querySelector(ControlMessage.metadata.tag);
    await elementIsStable(element);
    await elementIsStable(message);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(Control.metadata.tag)).toBeDefined();
  });

  it('should update associations and listeners when the native input changes', async () => {
    const replacement = document.createElement('input');
    replacement.required = true;
    input.replaceWith(replacement);
    await elementIsStable(element);
    expect(element.input).toBe(replacement);
    expect(label.htmlFor).toBe(replacement.id);
    replacement.dispatchEvent(new Event('blur'));
    expect(element.matches(':state(invalid)')).toBe(true);
    input.value = 'detached';
    input.dispatchEvent(new Event('input'));
    expect(element.matches(':state(dirty)')).toBe(false);

    replacement.dispatchEvent(new Event('input'));
    expect(element.matches(':state(dirty)')).toBe(true);
  });

  it('should restore horizontal layout after replacing the native input while narrow', async () => {
    const control = document.createElement(Control.metadata.tag);
    const original = document.createElement('input');
    control.layout = 'horizontal';
    control.style.width = '250px';
    control.append(original);
    fixture.append(control);
    await expect.poll(() => control.getAttribute('_effective-layout')).toBe('vertical');

    const replacement = document.createElement('input');
    original.replaceWith(replacement);
    await expect.poll(() => control.input).toBe(replacement);

    control.style.width = '700px';
    await expect.poll(() => control.getAttribute('_effective-layout')).toBe('horizontal');
  });

  it('should associate the datalist with a new input after the old input is removed', async () => {
    input.remove();
    await elementIsStable(element);

    const replacement = document.createElement('input');
    element.append(replacement);
    await elementIsStable(element);

    expect(label.htmlFor).toBe(replacement.id);
    expect(replacement.getAttribute('list')).toBe(datalist.id);
  });

  it('should assign nve-control attribute identifier', async () => {
    expect(element.hasAttribute('nve-control')).toBe(true);
  });

  it('should associate label to input', async () => {
    expect(input.id).toBe(label.htmlFor);
  });

  it('should assign label to label slot', async () => {
    expect(label.slot).toBe('label');
  });

  it('should associate message to input', async () => {
    await elementIsStable(element);
    expect(input.getAttribute('aria-describedby')).toBe(message.id);
  });

  it('should associate datalist to input', async () => {
    await elementIsStable(element);
    expect(input.getAttribute('list')).toBe(datalist.id);
  });

  it('should NOT associate datalist to input if child class disables _associateDatalist', async () => {
    element['_associateDatalist'] = false;
    input.setAttribute('list', '');
    element.shadowRoot.dispatchEvent(new Event('slotchange'));
    element.requestUpdate();
    await elementIsStable(element);
    expect(input.getAttribute('list')).toBe('');
  });

  it('should assign no-label style hook if no label element was provided', async () => {
    label.remove();
    expect(getComputedStyle(element.shadowRoot.querySelector('[part="_label"]')).display).toBe('none');
  });

  it('should assign no-message style hook if no control message was provided', async () => {
    message.remove();
    expect(getComputedStyle(element.shadowRoot.querySelector('[part="_messages"]')).display).toBe('none');
  });

  it('should assign no-message style hook if no visble control message was provided', async () => {
    message.hidden = true;
    expect(getComputedStyle(element.shadowRoot.querySelector('[part="_messages"]')).display).toBe('none');
  });

  it('should apply multiple attribute if input type is "multiple"', async () => {
    expect(element.hasAttribute('multiple')).toBe(false);
    element.input.multiple = true;
    element.shadowRoot.dispatchEvent(new Event('slotchange'));
    await elementIsStable(element);
    expect(element.hasAttribute('multiple')).toBe(true);
  });

  it('should apply nve-control attribute', async () => {
    expect(element.getAttribute('nve-control')).toBe('');
  });

  it('should not apply custom control style state if slotted input is a native input type', () => {
    expect(getComputedStyle(element).getPropertyValue('--control-type')).toBe('');
  });

  it('should reflect prominence attribute', async () => {
    expect(element.getAttribute('prominence')).toBe(null);
    element.prominence = 'muted';
    await elementIsStable(element);
    expect(element.getAttribute('prominence')).toBe('muted');
  });
});

describe(Control.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Control;
  let input: HTMLInputElement;
  let message: ControlMessage;
  let validationMessage: ControlMessage;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control>
        <label>label</label>
        <input type="text" required />
        <nve-control-message>message</nve-control-message>
        <nve-control-message error="valueMissing">required</nve-control-message>
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    input = fixture.querySelector('input');
    message = fixture.querySelector(ControlMessage.metadata.tag);
    validationMessage = fixture.querySelector(`${ControlMessage.metadata.tag}[error="valueMissing"]`);
    await elementIsStable(element);
    await elementIsStable(message);
    await elementIsStable(validationMessage);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should hide non-validation messages if input is invalid', async () => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await elementIsStable(element);
    expect(getComputedStyle(message).display).toBe('none');
    expect(validationMessage.hidden).toBe(false);
  });

  it('should show non-validation messages if input is valid', async () => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await elementIsStable(element);
    expect(getComputedStyle(message).display).toBe('none');
    expect(validationMessage.hidden).toBe(false);

    input.value = 'test';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    await elementIsStable(element);
    expect(getComputedStyle(message).display).toBe('block');
    expect(validationMessage.hidden).toBe(true);
  });

  it.each(['a direct replacement', 'a replacement with formnovalidate', 'removal before insertion'])(
    'clears the previous input’s validation for %s',
    async scenario => {
      expect(input.checkValidity()).toBe(false);
      await elementIsStable(element);
      expect(element.matches(':state(invalid)')).toBe(true);
      expect(validationMessage.hidden).toBe(false);

      const replacement = document.createElement('input');
      replacement.defaultValue = 'default';
      replacement.value = 'edited';
      replacement.formNoValidate = scenario === 'a replacement with formnovalidate';
      if (scenario === 'removal before insertion') {
        input.remove();
        await expect.poll(() => element.input).toBeFalsy();
        expect(element.matches(':state(invalid)')).toBe(false);
        expect(validationMessage.hidden).toBe(true);
        element.append(replacement);
      } else {
        input.replaceWith(replacement);
      }
      await expect.poll(() => element.input).toBe(replacement);
      await elementIsStable(element);

      expect(element.matches(':state(invalid)')).toBe(false);
      expect(validationMessage.hidden).toBe(true);
      expect(getComputedStyle(message).display).toBe('block');
      expect(replacement.value).toBe('edited');
    }
  );

  it('should restore validation and form reset listeners after reconnect', async () => {
    removeFixture(fixture);
    fixture = await createFixture(html`
      <form>
        <nve-control>
          <label>label</label>
          <input type="text" required />
          <nve-control-message>message</nve-control-message>
        </nve-control>
      </form>
    `);
    const form = fixture.querySelector('form');
    element = fixture.querySelector(Control.metadata.tag);
    input = fixture.querySelector('input');
    await elementIsStable(element);

    element.remove();
    form.appendChild(element);
    await elementIsStable(element);
    input.dispatchEvent(new Event('blur'));
    expect(element.matches(':state(invalid)')).toBe(true);

    const requestUpdate = vi.spyOn(element, 'requestUpdate');
    form.reset();

    expect(element.matches(':state(invalid)')).toBe(false);
    expect(requestUpdate).toHaveBeenCalledTimes(2);
  });
});

describe(`${Control.metadata.tag}: custom`, () => {
  let fixture: HTMLElement;
  let element: Control;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control>
        <label>label</label>
        <div nve-control="custom" tabindex="0" value=""></div>
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should focus input if custom and does not implement "showPicker"', async () => {
    expect(element.input.showPicker).toBeTruthy();

    element.input.checkValidity = () => true;
    element.input.showPicker();
    await element.updateComplete;
    expect(document.activeElement).toBe(element.input);
  });

  it('should create a control instance without throwing due to not yet slotted input', async () => {
    const control = document.createElement(Control.metadata.tag);
    control.id = 'nve-control-instance';
    document.body.appendChild(control);

    expect(document.querySelector('#nve-control-instance')).toBeDefined();
    control.remove();
  });

  it('should reset form control value when reset is called', async () => {
    const event = untilEvent(element, 'reset');
    element.input.value = 'test';
    await element.updateComplete;

    element.reset();
    expect(await event).toBeDefined();
    expect(element.input.value).toBe('');
  });

  it('should apply custom control style state if slotted input is a custom input type', () => {
    expect(getComputedStyle(element).getPropertyValue('--control-type')).toBe('custom');
  });
});

describe(`${Control.metadata.tag}: fit-text input`, () => {
  let fixture: HTMLElement;
  let element: Control;
  let input: HTMLInputElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control fit-text>
        <label>label</label>
        <input type="text" value="1234" />
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    input = fixture.querySelector('input');
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should set input width to text content width', async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const fitTextWidth = input.getBoundingClientRect().width;

    element.fitText = false;
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(resolve));

    expect(fitTextWidth).toBeLessThan(input.getBoundingClientRect().width);
  });

  it('should update input width to text content width', async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const initialWidth = input.getBoundingClientRect().width;

    input.value = '123456789012345678901234567890';
    input.dispatchEvent(new Event('input'));
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(resolve));

    expect(input.getBoundingClientRect().width).toBeGreaterThan(initialWidth);
  });

  it('should update input width to native date content width', async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const textWidth = input.getBoundingClientRect().width;

    input.type = 'date';
    input.value = '';
    input.dispatchEvent(new Event('input'));
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(resolve));

    expect(input.getBoundingClientRect().width).toBeGreaterThan(textWidth);
  });
});

describe(`${Control.metadata.tag}: fit-text select`, () => {
  let fixture: HTMLElement;
  let element: Control;
  let select: HTMLSelectElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control fit-text>
        <label>label</label>
        <select>
          <option value="short">Short</option>
          <option value="long">A much longer option</option>
        </select>
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    select = fixture.querySelector('select');
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should update select width to selected content width', async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const initialWidth = select.getBoundingClientRect().width;

    select.value = 'long';
    select.dispatchEvent(new Event('change'));
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(resolve));

    expect(select.getBoundingClientRect().width).toBeGreaterThan(initialWidth);
  });
});

describe(`${Control.metadata.tag}: fit-content input`, () => {
  let fixture: HTMLElement;
  let element: Control;
  let input: HTMLInputElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control fit-content>
        <label>label</label>
        <input type="text" />
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    input = fixture.querySelector('input');
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should update control width to input browser default content', async () => {
    await elementIsStable(element);
    await new Promise(r => requestAnimationFrame(r));
    expect(Math.floor(input.getBoundingClientRect().width) > 100).toBe(true);
    expect(Math.floor(input.getBoundingClientRect().width) < 250).toBe(true);
  });

  it('should bypass responsive collapse when fit-content is enabled', async () => {
    element.layout = 'horizontal';
    element.style.width = '250px';
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(element.layout).toBe('horizontal');
    expect(element.getAttribute('_effective-layout')).toBe('horizontal');
    element.layout = 'horizontal-inline';
    element.style.width = '200px';
    await elementIsStable(element);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(element.layout).toBe('horizontal-inline');
    expect(element.getAttribute('_effective-layout')).toBe('horizontal-inline');
  });
});

describe(`${Control.metadata.tag}: responsive layout`, () => {
  let fixture: HTMLElement;
  let element: Control;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-control layout="horizontal" style="width: 650px; height: 150px">
        <label>label</label>
        <input type="text" />
      </nve-control>
    `);
    element = fixture.querySelector(Control.metadata.tag);
    await elementIsStable(element);
    await expect.poll(() => element.getAttribute('_effective-layout')).toBe('horizontal');
  });

  afterEach(() => removeFixture(fixture));

  async function resize(width: number, layout: Control['layout'] | null) {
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

  it('should preserve the effective layout on resize with fit-content', async () => {
    await resize(250, 'vertical');
    element.fitContent = true;
    await elementIsStable(element);
    await resize(200, 'vertical');
    element.layout = 'horizontal-inline';
    await elementIsStable(element);
    await resize(250, 'horizontal-inline');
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
