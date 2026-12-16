// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { Textarea } from '@nvidia-elements/core/textarea';

import { createFixture, removeFixture, elementIsStable } from '@internals/testing';
import '@nvidia-elements/core/textarea/define.js';

describe(Textarea.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Textarea;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-textarea>
        <label>label</label>
        <textarea></textarea>
      </nve-textarea>
    `);
    element = fixture.querySelector(Textarea.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should update label alignment when the effective layout changes', async () => {
    element.layout = 'horizontal';
    element.style.cssText = 'width: 650px; height: 150px';
    await expect.poll(() => element.getAttribute('_effective-layout')).toBe('horizontal');
    await elementIsStable(element);
    const label = fixture.querySelector('label');
    expect(getComputedStyle(label).alignSelf).toBe('start');

    element.style.width = '250px';
    await expect.poll(() => element.getAttribute('_effective-layout')).toBe('vertical');
    await elementIsStable(element);
    expect(element.layout).toBe('horizontal');
    expect(getComputedStyle(label).alignSelf).toBe('center');
  });

  it('should define element', () => {
    expect(customElements.get(Textarea.metadata.tag)).toBeDefined();
  });

  it('should find the slotted textarea as its input', async () => {
    await elementIsStable(element);
    const textarea = fixture.querySelector('textarea');
    expect(element.input).toBe(textarea);
  });

  it('should paint the focus-visible field with the highlight outline', async () => {
    const field = fixture.querySelector('textarea');
    const input = element.shadowRoot?.querySelector('[input]');
    if (!(field instanceof HTMLTextAreaElement) || !(input instanceof HTMLElement)) {
      throw new Error('Missing textarea field.');
    }

    field.focus({ focusVisible: true });
    await elementIsStable(element);
    const outline = getComputedStyle(input);
    expect(outline.outlineStyle).toBe('solid');
    expect(outline.outlineWidth).toBe('2px');
  });
});
