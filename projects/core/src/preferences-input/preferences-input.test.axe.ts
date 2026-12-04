// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import { PreferencesInput } from '@nvidia-elements/core/preferences-input';
import '@nvidia-elements/core/preferences-input/define.js';

describe(PreferencesInput.metadata.tag, () => {
  it('should pass axe check', async ({ onTestFinished }) => {
    const style = new CSSStyleSheet();
    style.replaceSync(`
      :root {
       --nve-config-color-scheme-light: true;
       --nve-config-color-scheme-dark: true;
       --nve-config-color-scheme-high-contrast: true;
       --nve-config-scale-compact: true;
       --nve-config-reduced-motion: true;
      }
    `);
    document.adoptedStyleSheets.push(style);
    onTestFinished(() => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== style);
    });

    const fixture = await createFixture(html`
      <nve-preferences-input></nve-preferences-input>
    `);
    onTestFinished(() => removeFixture(fixture));
    await elementIsStable(fixture.querySelector(PreferencesInput.metadata.tag));
    const results = await runAxe([PreferencesInput.metadata.tag]);
    expect(results.violations.length).toBe(0);
  });
});
