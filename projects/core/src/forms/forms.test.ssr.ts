// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { Control } from '@nvidia-elements/core/forms';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/core/forms/define.js';

describe(Control.metadata.tag, () => {
  it('should pass baseline ssr check', async () => {
    const result = await ssrRunner.render(html`
      <nve-control>
        <label>label</label>
        <input />
        <nve-control-message>message</nve-control-message>
      </nve-control>
    `);
    expect(result.includes('shadowroot="open"')).toBe(true);
    expect(result.includes('nve-control')).toBe(true);
    expect(result.includes('nve-control-message')).toBe(true);
  });

  it('should render the preferred control layout during ssr', async () => {
    const result = await ssrRunner.render(html`<nve-control layout="horizontal"><input /></nve-control>`);
    expect(result).toContain('_effective-layout="horizontal"');
    expect(result).toContain(' layout="horizontal"');
  });

  it('should render the preferred group layout during ssr', async () => {
    const result = await ssrRunner.render(html`<nve-control-group layout="horizontal"></nve-control-group>`);
    expect(result).toContain('_effective-layout="horizontal"');
    expect(result).toContain(' layout="horizontal"');
  });
});
