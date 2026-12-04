// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';
import { visualRunner } from '@internals/vite';

describe('viewport detail visual', () => {
  test('viewport detail should match visual baseline', async () => {
    const report = await visualRunner.render('detail', template(), { waitFor: waitForContent });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('viewport detail should match visual baseline dark theme', async () => {
    const report = await visualRunner.render('detail.dark', template('dark'), { waitFor: waitForContent });
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });
});

async function waitForContent(waitForFunction: (...args: unknown[]) => Promise<unknown>) {
  await waitForFunction(() => {
    const contents = [...document.querySelectorAll('nve-viewport-detail')];
    return (
      contents.length === 2 &&
      contents.every(content => {
        const scale = content.closest('nve-viewport')?.scale;
        return scale !== undefined && content.eligible && content.detailLevel === (scale < 0.5 ? 'reduced' : 'full');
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
    ${[1, 0.4]
      .map(
        scale => /* html */ `
      <nve-viewport scale="${scale}" style="width: 480px; height: 280px; --min-height: 0">
        <nve-viewport-detailset container="full"
          style="position: absolute; left: 20px; top: 20px; width: 400px; height: 240px">
          <nve-viewport-detail>
            <article style="box-sizing: border-box; width: 100%; height: 100%; padding: 24px">
              <h2 nve-text="heading sm">•︎•︎•︎</h2>
              <label>•︎•︎•︎ <input aria-label="Report title" value="•︎•︎•︎" /></label>
              <p nve-text="body">•︎•︎•︎ •︎•︎•︎ •︎•︎•︎</p>
            </article>
          </nve-viewport-detail>
          <svg slot="overview" role="img" aria-label="Report outline" viewBox="0 0 400 240" width="100%" height="100%">
            <rect x="24" y="24" width="352" height="192" fill="var(--nve-sys-accent-primary-background)"></rect>
          </svg>
        </nve-viewport-detailset>
      </nve-viewport>
    `
      )
      .join('')}
  `;
}
