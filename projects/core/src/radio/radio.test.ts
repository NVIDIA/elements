// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { Radio } from '@nvidia-elements/core/radio';

import { createFixture, removeFixture, elementIsStable } from '@internals/testing';
import '@nvidia-elements/core/radio/define.js';

describe(Radio.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Radio;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-radio>
        <label>label</label>
        <input type="radio" />
      </nve-radio>
    `);
    const radio = fixture.querySelector(Radio.metadata.tag);
    if (!(radio instanceof Radio)) throw new Error('Expected a radio element');
    element = radio;
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(Radio.metadata.tag)).toBeDefined();
  });

  it('should add :state(checked) when input is clicked', async () => {
    const input = getRadioInput(element);
    expect(element.matches(':state(checked)')).toBe(false);

    input.click();
    await elementIsStable(element);
    expect(element.matches(':state(checked)')).toBe(true);
  });

  it('should reset checked state to the native default', async () => {
    const input = getRadioInput(element);
    input.defaultChecked = true;
    input.checked = false;

    element.reset();
    await elementIsStable(element);

    expect(input.checked).toBe(true);
  });
});

describe(`${Radio.metadata.tag} - radio group`, () => {
  let fixture: HTMLElement;
  let radio1: Radio;
  let radio2: Radio;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-radio-group>
        <label>group</label>
        <nve-radio>
          <label>option 1</label>
          <input type="radio" name="test-group" />
        </nve-radio>
        <nve-radio>
          <label>option 2</label>
          <input type="radio" name="test-group" />
        </nve-radio>
      </nve-radio-group>
    `);
    const [first, second] = fixture.querySelectorAll(Radio.metadata.tag);
    if (!(first instanceof Radio) || !(second instanceof Radio)) throw new Error('Expected two radio elements');
    radio1 = first;
    radio2 = second;
    await elementIsStable(radio1);
    await elementIsStable(radio2);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should deselect first radio when second is clicked in same group', async () => {
    const input1 = getRadioInput(radio1);
    const input2 = getRadioInput(radio2);

    input1.click();
    await elementIsStable(radio1);
    expect(radio1.matches(':state(checked)')).toBe(true);
    expect(radio2.matches(':state(checked)')).toBe(false);

    input2.click();
    await elementIsStable(radio1);
    await elementIsStable(radio2);
    expect(radio1.matches(':state(checked)')).toBe(false);
    expect(radio2.matches(':state(checked)')).toBe(true);
  });
});

function getRadioInput(radio: Radio) {
  const input = radio.querySelector('input');
  if (!input) throw new Error('Expected a radio input');
  return input;
}
