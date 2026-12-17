// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { RadioGroup } from './radio-group.js';
import './define.js';

describe('RadioGroup', () => {
  let fixture: HTMLElement;
  let group: RadioGroup;

  beforeEach(async () => {
    fixture = await createFixture(
      html`<nve-radio-group
        ><label>Options</label><nve-radio><input type="radio" aria-label="First" /></nve-radio
        ><nve-radio><input type="radio" aria-label="Second" /></nve-radio
      ></nve-radio-group>`
    );
    const radioGroup = fixture.querySelector(RadioGroup.metadata.tag);
    if (!(radioGroup instanceof RadioGroup)) throw new Error('Expected a radio group');
    group = radioGroup;
    await elementIsStable(group);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('associates its label and both child controls', () => {
    expect(group).toBeInstanceOf(RadioGroup);
    expect(group.label?.textContent).toBe('Options');
    expect(group.label?.slot).toBe('label');
    expect(group.inputs.filter(input => input instanceof HTMLInputElement)).toHaveLength(2);
    expect(group._internals.role).toBe('group');
  });

  it('applies inherited layout and prominence properties', async () => {
    group.style.cssText = 'display: block; width: 650px; height: 150px';
    group.layout = 'horizontal';
    group.prominence = 'muted';
    await elementIsStable(group);
    expect(group.layout).toBe('horizontal');
    await expect.poll(() => group.getAttribute('_effective-layout')).toBe('horizontal');
    expect(group.getAttribute('prominence')).toBe('muted');
  });
});
