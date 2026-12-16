// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, afterEach } from 'vitest';

import { IconButton } from '@nvidia-elements/core/icon-button';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import '@nvidia-elements/core/icon-button/define.js';

describe(IconButton.metadata.tag, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
  });

  it.each([
    {
      variant: 'button',
      template: html`<nve-icon-button icon-name="add" aria-label="icon button"></nve-icon-button>`
    },
    {
      variant: 'link',
      template: html`
        <nve-icon-button icon-name="link">
          <a href="https://example.com" aria-label="Documentation"></a>
        </nve-icon-button>
      `
    }
  ])('should pass axe check as a $variant', async ({ template }) => {
    fixture = await createFixture(template);
    const element = required(fixture.querySelector(IconButton.metadata.tag), 'Expected an icon button');
    await elementIsStable(element);

    const results = await runAxe([IconButton.metadata.tag]);
    expect(results.violations).toEqual([]);
  });
});
