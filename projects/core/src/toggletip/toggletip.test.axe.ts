// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { Toggletip } from '@nvidia-elements/core/toggletip';

import { createFixture, removeFixture, elementIsStable } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import '@nvidia-elements/core/toggletip/define.js';

describe(Toggletip.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Toggletip;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button popovertarget="toggletip">button</button>
      <nve-toggletip id="toggletip" closable>hello</nve-toggletip>
    `);
    element = fixture.querySelector(Toggletip.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should pass axe check', async () => {
    const results = await runAxe([Toggletip.metadata.tag]);
    expect(results.violations.length).toBe(0);
  });
});
