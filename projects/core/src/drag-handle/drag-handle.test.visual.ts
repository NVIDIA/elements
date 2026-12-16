// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';

import { visualRunner } from '@internals/vite';

describe('drag-handle visual', () => {
  test('should match the light theme baseline', async () => {
    const report = await visualRunner.render('drag-handle.light', template('light'), { network: true });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('should match the dark theme baseline', async () => {
    const report = await visualRunner.render('drag-handle.dark', template('dark'), { network: true });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});

function template(theme: 'light' | 'dark') {
  return /* html */ `
    <script type="module">
      import '@nvidia-elements/core/drag-handle/define.js';
      document.documentElement.setAttribute('nve-theme', 'root ${theme}');
    </script>
    <div nve-layout="row gap:md pad:md">
      <nve-drag-handle aria-label="Move item"></nve-drag-handle>
      <nve-drag-handle pressed aria-label="Move selected item"></nve-drag-handle>
      <nve-drag-handle disabled aria-label="Move unavailable item"></nve-drag-handle>
    </div>
  `;
}
