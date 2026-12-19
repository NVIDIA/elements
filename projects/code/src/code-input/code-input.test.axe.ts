// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import './define.js';

describe('nve-code-input accessibility', () => {
  let fixture: HTMLElement;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
  });

  async function setup() {
    fixture = await createFixture(html`
      <form>
        <label for="source">Source code</label>
        <nve-code-input id="source" name="source" value="const answer = 42;"></nve-code-input>
      </form>
    `);
    const input = fixture.querySelector('nve-code-input')!;
    await input.whenReady();
    await elementIsStable(input);
    return input;
  }

  it('labels editable source', async () => {
    await setup();
    expect((await runAxe(['nve-code-input'])).violations).toEqual([]);
  });

  it('keeps read-only source accessible', async () => {
    const input = await setup();
    input.readOnly = true;
    await elementIsStable(input);
    expect((await runAxe(['nve-code-input'])).violations).toEqual([]);
  });

  it('keeps disabled source accessible', async () => {
    const input = await setup();
    input.disabled = true;
    await elementIsStable(input);
    expect((await runAxe(['nve-code-input'])).violations).toEqual([]);
  });
});
