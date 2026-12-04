// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { visualRunner } from '@internals/vite';

describe('viewport detailset visual', () => {
  test('viewport detailset should match visual baseline', async () => {
    const report = await visualRunner.render('detailset', template(), { waitFor: waitForDetailsets });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('viewport detailset should match visual baseline dark theme', async () => {
    const report = await visualRunner.render('detailset.dark', template('dark'), { waitFor: waitForDetailsets });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});

async function waitForDetailsets(waitForFunction: (...args: unknown[]) => Promise<unknown>) {
  await waitForFunction(() => {
    const detailsets = [...document.querySelectorAll('nve-viewport-detailset')];
    return (
      detailsets.length === 6 &&
      detailsets.every(detailset => {
        const scale = detailset.closest('nve-viewport')?.scale;
        if (scale === undefined) return false;
        const has = (slot: string) => [...detailset.children].some(child => child.slot === slot);
        const expected = scale < 0.25 && has('overview') ? 'overview' : scale < 0.5 && has('reduced') ? 'reduced' : '';
        return detailset.shadowRoot?.querySelector<HTMLSlotElement>('.branch:not([inert]) slot')?.name === expected;
      })
    );
  });
}

function template(theme: '' | 'dark' = '') {
  return /* html */ `
    <script type="module">
      import '@nvidia-elements/viewport/viewport/define.js';
      import '@nvidia-elements/viewport/detailset/define.js';
      document.documentElement.setAttribute('nve-theme', '${theme}');
    </script>
    <nve-viewport style="width: 560px; height: 190px; --min-height: 0">
      ${['inset', 'full', 'flat']
        .map(
          (container, index) => /* html */ `
        <nve-viewport-detailset container="${container}"
          style="position: absolute; left: ${20 + index * 180}px; top: 20px; width: 160px; height: 140px">
          <div style="padding: 16px">•︎•︎•︎</div>
        </nve-viewport-detailset>
      `
        )
        .join('')}
    </nve-viewport>
    ${[1, 0.4, 0.15]
      .map(
        scale => /* html */ `
      <nve-viewport scale="${scale}" style="width: 560px; height: 240px; --min-height: 0">
        <nve-viewport-detailset style="position: absolute; left: 20px; top: 20px; width: 320px; height: 200px">
          <nve-viewport-detail>
            <svg role="img" aria-label="Detailed diagram" viewBox="0 0 320 200" width="100%" height="100%">
              <rect x="24" y="24" width="272" height="152" rx="8" fill="none" stroke="currentColor"></rect>
              <path d="M80 100H240M160 60V140" stroke="currentColor"></path>
              <circle cx="80" cy="100" r="24" fill="var(--nve-sys-accent-primary-background)"></circle>
              <circle cx="240" cy="100" r="24" fill="var(--nve-sys-accent-primary-background)"></circle>
              <text x="24" y="20" fill="currentColor">•︎•︎•︎</text>
            </svg>
          </nve-viewport-detail>
          <svg slot="reduced" role="img" aria-label="Reduced diagram" viewBox="0 0 320 200" width="100%" height="100%">
            <path d="M80 100H240" stroke="currentColor" stroke-width="4"></path>
            <circle cx="80" cy="100" r="24" fill="var(--nve-sys-accent-primary-background)"></circle>
            <circle cx="240" cy="100" r="24" fill="var(--nve-sys-accent-primary-background)"></circle>
          </svg>
          <svg slot="overview" role="img" aria-label="Diagram outline" viewBox="0 0 320 200" width="100%" height="100%">
            <rect x="24" y="24" width="272" height="152" fill="var(--nve-sys-accent-primary-background)"></rect>
          </svg>
        </nve-viewport-detailset>
      </nve-viewport>
    `
      )
      .join('')}
  `;
}
