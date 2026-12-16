// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';

import { visualRunner } from '@internals/vite';

describe('listbox visual', () => {
  test.each([
    { name: 'listbox', theme: '', width: 440, multiple: false },
    { name: 'listbox.dark', theme: 'dark', width: 440, multiple: false },
    { name: 'listbox.narrow', theme: '', width: 200, multiple: false },
    { name: 'listbox.multiple', theme: '', width: 440, multiple: true },
    { name: 'listbox.no-indicator', theme: '', width: 440, multiple: true, noIndicator: true }
  ])('matches the $name baseline', async ({ name, theme, width, multiple, noIndicator = false }) => {
    const report = await visualRunner.render(
      name,
      /* html */ `
        <script type="module">
          import '@nvidia-elements/core/listbox/define.js';
          document.documentElement.setAttribute('nve-theme', '${theme}');
        </script>
        <nve-listbox style="inline-size: ${width}px;" ${noIndicator ? 'no-indicator' : ''}>
          <label for="options">•︎•︎•︎•︎•︎•︎</label>
          <select id="options" size="2" ${multiple ? 'multiple' : ''}>
            <option value="1" selected>
              <span nve-text="label semibold">•︎•︎•︎•︎•︎•︎</span>
              <span nve-text="body muted">•︎•︎•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎•︎</span>
              <span nve-text="body muted">•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎</span>
            </option>
            <option value="2">
              <span nve-text="label semibold">•︎•︎•︎•︎•︎•︎</span>
              <span nve-text="body muted">•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎•︎</span>
              <span nve-text="body muted">•︎•︎•︎•︎•︎•︎ •︎•︎•︎•︎•︎</span>
            </option>
          </select>
        </nve-listbox>
      `,
      {
        waitFor: async waitFor => {
          if (!noIndicator) return;

          // The indicators occupy less than 1% of the screenshot.
          const indicators = await waitFor(() => {
            const option = document.querySelector('option:checked');
            return option && ['::before', '::checkmark'].map(pseudo => getComputedStyle(option, pseudo).display);
          });
          expect(await indicators.jsonValue()).toEqual(['none', 'none']);
        }
      }
    );
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});
