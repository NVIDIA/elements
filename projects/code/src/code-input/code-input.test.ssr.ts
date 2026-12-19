// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { ssrRunner } from '@internals/vite';
import './define.js';
describe('nve-code-input server rendering', () => {
  it('preserves form configuration and loading composition without constructing a native editor', async () => {
    const result = await ssrRunner.render(
      html`<nve-code-input name="draft" value="initial"><span slot="loading">Preparing field</span></nve-code-input>`
    );
    expect(result).toContain('shadowroot="open"');
    expect(result).toContain('name="draft"');
    expect(result).toContain('value="initial"');
    expect(result).toContain('Preparing field');
    expect(result).not.toContain('contenteditable="true"');
  });
});
