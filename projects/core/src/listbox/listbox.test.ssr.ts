// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { Listbox } from '@nvidia-elements/core/listbox';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/core/listbox/define.js';

describe(Listbox.metadata.tag, () => {
  it('renders the slotted native field and selected option on the server', async () => {
    const result = await ssrRunner.render(html`
      <nve-listbox>
        <label for="mode">Run mode</label>
        <select id="mode" name="mode" size="2">
          <option value="standard" selected
            ><span><strong>Standard</strong> <small>Balanced performance.</small></span></option
          >
          <option value="priority">Priority</option>
        </select>
      </nve-listbox>
    `);
    expect(result).toContain('shadowroot="open"');
    expect(result).toContain('<select id="mode" name="mode" size="2">');
    expect(result).toMatch(/<option\s+value="standard"\s+selected\s*>/);
    expect(result).toContain('<strong>Standard</strong>');
  });
});
