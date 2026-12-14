// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import { Listbox } from '@nvidia-elements/core/listbox';
import '@nvidia-elements/core/listbox/define.js';

describe.each([
  { multiple: false, disabled: false },
  { multiple: true, disabled: false },
  { multiple: false, disabled: true }
])(Listbox.metadata.tag + ' multiple=$multiple disabled=$disabled', ({ multiple, disabled }) => {
  let fixture: HTMLElement;

  afterEach(() => removeFixture(fixture));

  it('passes axe with a labeled rich option', async () => {
    fixture = await createFixture(html`
        <nve-listbox>
          <label>Run mode</label>
          <select size="2" ?multiple=${multiple} ?disabled=${disabled}>
            <option value="standard" selected aria-label="Standard. Balanced performance.">
              <span><strong>Standard</strong> <small>Balanced performance.</small></span>
            </option>
            <option value="priority">Priority</option>
          </select>
        </nve-listbox>
      `);
    await elementIsStable(fixture.querySelector(Listbox.metadata.tag));
    const results = await runAxe([Listbox.metadata.tag]);
    expect(results.violations).toHaveLength(0);
  });
});
