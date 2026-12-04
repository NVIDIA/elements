// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from 'vitest';

import { visualRunner } from '@internals/vite';

describe('viewport detailset visual', () => {
  for (const theme of ['', 'dark'] as const) {
    test(`viewport detailset overview should match visual baseline${theme ? ' dark theme' : ''}`, async () => {
      const report = await visualRunner.render(
        `detailset-overview${theme ? '.dark' : ''}`,
        representationTemplate(theme, { scale: 0.2, slot: 'overview' }),
        {
          waitFor: async wait => {
            await wait(detailSetsReady);
          }
        }
      );

      expect(report.maxDiffPercentage).toBeLessThan(1);
    });

    test(`viewport detailset reduced should match visual baseline${theme ? ' dark theme' : ''}`, async () => {
      const report = await visualRunner.render(
        `detailset-reduced${theme ? '.dark' : ''}`,
        representationTemplate(theme, { scale: 0.4, slot: 'reduced' }),
        {
          waitFor: async wait => {
            await wait(detailSetsReady);
          }
        }
      );

      expect(report.maxDiffPercentage).toBeLessThan(1);
    });

    test(`viewport detailset full should match visual baseline${theme ? ' dark theme' : ''}`, async () => {
      const report = await visualRunner.render(
        `detailset-full${theme ? '.dark' : ''}`,
        representationTemplate(theme, { scale: 1, slot: '' }),
        {
          waitFor: async wait => {
            await wait(detailSetsReady);
          }
        }
      );

      expect(report.maxDiffPercentage).toBeLessThan(1);
    });

    test(`viewport detailset surfaces should match visual baseline${theme ? ' dark theme' : ''}`, async () => {
      const report = await visualRunner.render(
        `detailset-appearances${theme ? '.dark' : ''}`,
        appearancesTemplate(theme),
        {
          waitFor: async wait => {
            await wait(detailSetsReady);
          }
        }
      );

      expect(report.maxDiffPercentage).toBeLessThan(1);
    });

    test(`viewport detailset HTML content should match visual baseline${theme ? ' dark theme' : ''}`, async () => {
      const report = await visualRunner.render(`detailset-content${theme ? '.dark' : ''}`, contentTemplate(theme), {
        waitFor: async wait => {
          await wait(detailSetsReady);
        }
      });

      expect(report.maxDiffPercentage).toBeLessThan(1);
    });
  }
});

function detailSetsReady() {
  const detailsets = [...document.querySelectorAll<HTMLElement>('[data-visual-detailset]')];

  return (
    detailsets.length > 0 &&
    detailsets.every(detailset => {
      const viewport = detailset.closest('nve-viewport');
      const bounds = detailset.getBoundingClientRect();
      const slot = detailset.shadowRoot?.querySelector<HTMLSlotElement>('.representation:not([inert]) slot');

      return (
        viewport?.hasUpdated && slot?.name === detailset.dataset.expectedSlot && bounds.width > 0 && bounds.height > 0
      );
    })
  );
}

function representationTemplate(
  theme: '' | 'dark',
  { scale, slot }: { scale: number; slot: '' | 'overview' | 'reduced' }
) {
  return /* html */ `
    <script type="module">
      import '@nvidia-elements/viewport/viewport/define.js';
      import '@nvidia-elements/viewport/detailset/define.js';
      document.documentElement.setAttribute('nve-theme', '${theme}');
    </script>
    <style>
      body { min-width: 0; }
    </style>
    <nve-viewport x="${-8 / scale}" y="${-8 / scale}" scale="${scale}"
      style="width: ${900 * scale + 16}px; height: ${600 * scale + 16}px; --min-height: 0">
      <nve-viewport-detailset data-visual-detailset data-expected-slot="${slot}" style="width: 900px; height: 600px">
        <svg slot="overview" width="900" height="600" role="img" aria-label="Three shapes at overview detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
        </svg>

        <svg slot="reduced" width="900" height="600" role="img" aria-label="Three shapes at reduced detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
          <g fill="none" stroke-width="4">
            <g stroke="var(--nve-ref-color-green-jade-800)">
              <circle cx="200" cy="400" r="72"></circle>
            </g>
            <g stroke="var(--nve-ref-color-blue-cobalt-800)">
              <rect x="374" y="124" width="152" height="152" rx="28"></rect>
            </g>
            <g stroke="var(--nve-ref-color-purple-lavender-800)">
              <path d="M700 320L780 400L700 480L620 400Z"></path>
            </g>
          </g>
        </svg>

        <svg width="900" height="600" role="img" aria-label="Three shapes at full detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
          <g fill="none" stroke-width="4">
            <g stroke="var(--nve-ref-color-green-jade-800)">
              <circle cx="200" cy="400" r="72"></circle>
              <circle cx="200" cy="400" r="36"></circle>
              <path d="M200 328V472M128 400H272"></path>
            </g>
            <g stroke="var(--nve-ref-color-blue-cobalt-800)">
              <rect x="374" y="124" width="152" height="152" rx="28"></rect>
              <path d="M424 124V276M474 124V276M374 174H526M374 224H526"></path>
            </g>
            <g stroke="var(--nve-ref-color-purple-lavender-800)">
              <path d="M700 320L780 400L700 480L620 400ZM700 320V480M620 400H780"></path>
            </g>
          </g>
        </svg>
      </nve-viewport-detailset>
    </nve-viewport>
  `;
}

function appearancesTemplate(theme: '' | 'dark') {
  return /* html */ `
    <script type="module">
      import '@nvidia-elements/viewport/viewport/define.js';
      import '@nvidia-elements/viewport/detailset/define.js';
      document.documentElement.setAttribute('nve-theme', '${theme}');
    </script>
    <nve-viewport style="width: 680px; height: 156px; --min-height: 0">
      ${[
        { name: 'inset', container: 'inset', custom: '' },
        { name: 'full', container: 'full', custom: '' },
        { name: 'flat', container: 'flat', custom: '' },
        {
          name: 'custom',
          container: 'inset',
          custom:
            '--background: var(--nve-ref-color-blue-cobalt-600); --border: 3px solid var(--nve-ref-color-blue-cobalt-800); --border-radius: 24px; --box-shadow: 4px 4px 0 var(--nve-ref-color-blue-cobalt-800)'
        }
      ]
        .map(
          ({ name, container, custom }, index) => /* html */ `
          <nve-viewport-detailset id="${name}" container="${container}" data-visual-detailset data-expected-slot=""
            style="left: ${8 + index * 168}px; top: 8px; width: 160px; height: 140px; ${custom}">
            <div nve-layout="row align:center full">•︎•︎•︎</div>
          </nve-viewport-detailset>
        `
        )
        .join('')}
    </nve-viewport>
  `;
}

function contentTemplate(theme: '' | 'dark') {
  return /* html */ `
    <script type="module">
      import '@nvidia-elements/core/input/define.js';
      import '@nvidia-elements/viewport/viewport/define.js';
      import '@nvidia-elements/viewport/detailset/define.js';
      document.documentElement.setAttribute('nve-theme', '${theme}');
    </script>
    <nve-viewport style="width: 480px; height: 208px; --min-height: 0">
      <nve-viewport-detailset data-visual-detailset data-expected-slot=""
        style="left: 8px; top: 8px; width: 464px; height: 192px">
        <nve-viewport-detail>
          <form nve-layout="column gap:md pad:md">
            <nve-input>
              <label>•︎•︎•︎</label>
              <input name="title" value="•︎•︎•︎" />
            </nve-input>
            <nve-input>
              <label>•︎•︎•︎</label>
              <input name="replicas" type="number" value="3" />
            </nve-input>
          </form>
        </nve-viewport-detail>
      </nve-viewport-detailset>
    </nve-viewport>
  `;
}
