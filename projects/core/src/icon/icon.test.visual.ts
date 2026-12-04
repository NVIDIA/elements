// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { visualRunner } from '@internals/vite';
import { ICON_NAMES, ICON_NAMES_SOLID } from '@nvidia-elements/core/icon';

const catalogImports = [...ICON_NAMES, ...ICON_NAMES_SOLID.map(name => `${name}-solid`)]
  .map(name => `import '@nvidia-elements/core/icon/icons/${name}.js';`)
  .join('\n');

describe('icon visual', () => {
  test('icon should match visual baseline', async () => {
    const report = await visualRunner.render('icon', template(), { waitFor: waitForIcons });
    expect(report.maxDiffPercentage).toBeLessThan(0.1);
  });

  test('icon should match visual baseline dark theme', async () => {
    const report = await visualRunner.render('icon.dark', template('dark'), { waitFor: waitForIcons });
    expect(report.maxDiffPercentage).toBeLessThan(0.1);
  });

  // icon.css intentionally scales down these icons
  const ICONS_WITH_OPTICAL_SPACING = [
    'arrow',
    'arrow-angle',
    'cancel',
    'caret',
    'chevron',
    'double-chevron',
    'split-horizontal',
    'split-none',
    'split-vertical',
    'stop'
  ];

  test('icon by default should not have any ghost empty space between its intrinsic dimensions and svg viewbox', async () => {
    const report = await visualRunner.render(
      'icon.no-ghost-space',
      /* html */ `
      <script type="module">
        import '@nvidia-elements/core/icon/define.js';
        ${catalogImports}
        document.documentElement.setAttribute('nve-theme', 'light');
      </script>

      <style>
        nve-icon {
          --width: var(--nve-ref-size-1000);
          --height: var(--nve-ref-size-1000);
          --color: blue;
          outline: 1px solid blue;
        }
      </style>

      <div nve-layout="row gap:sm align:wrap" style="max-width: 1000px;">
        ${ICON_NAMES.filter(i => !ICONS_WITH_OPTICAL_SPACING.includes(i))
          .map(i => `<nve-icon name="${i}"></nve-icon>`)
          .join('')}
        ${ICON_NAMES_SOLID.filter(i => !ICONS_WITH_OPTICAL_SPACING.includes(i))
          .map(i => `<nve-icon name="${i}" appearance="solid"></nve-icon>`)
          .join('')}
      </div>
    `,
      { waitFor: waitForIcons }
    );
    expect(report.maxDiffPercentage).toBeLessThan(0.1);
  });

  test('subset of curated icons should have explicit optical spacing between rendered svg and its intrinsic dimensions', async () => {
    const report = await visualRunner.render(
      'icon.explicit-optical-spacing',
      /* html */ `
      <script type="module">
        import '@nvidia-elements/core/icon/define.js';
        document.documentElement.setAttribute('nve-theme', 'light');
      </script>
  
      <style>
        nve-icon {
          --width: var(--nve-ref-size-1000);
          --height: var(--nve-ref-size-1000);
          --color: blue;
          outline: 1px solid blue;
        }
      </style>
  
      <div nve-layout="row gap:sm align:wrap" style="max-width: 1024px;">
        ${ICONS_WITH_OPTICAL_SPACING.map(i => `<nve-icon name="${i}"></nve-icon>`).join('')}
      </div>
    `,
      { waitFor: waitForIcons }
    );
    expect(report.maxDiffPercentage).toBeLessThan(0.1);
  });

  test('solid icon should match visual baseline', async () => {
    const report = await visualRunner.render(
      'icon.solid',
      /* html */ `
      <script type="module">
        import '@nvidia-elements/core/icon/define.js';
        document.documentElement.setAttribute('nve-theme', 'light');
      </script>
  
      <style>
        nve-icon {
          --width: var(--nve-ref-size-1000);
          --height: var(--nve-ref-size-1000);
          --color: blue;
          outline: 1px solid blue;
        }
      </style>

      <div nve-layout="row gap:sm align:wrap" style="max-width: 1024px;">
        ${ICON_NAMES_SOLID.map(i => `<nve-icon name="${i}" appearance="solid"></nve-icon>`).join('')}
      </div>
    `,
      { waitFor: waitForIcons }
    );
    expect(report.maxDiffPercentage).toBeLessThan(0.1);
  });
});

async function waitForIcons(waitForFunction: (...args: unknown[]) => Promise<unknown>) {
  await waitForFunction(() =>
    Array.from(document.querySelectorAll('nve-icon')).every(icon => icon.shadowRoot?.querySelector('svg'))
  );
}

function template(theme: '' | 'dark' = '') {
  return /* html */ `
  <script type="module">
    import '@nvidia-elements/core/icon/define.js';
    ${catalogImports}
    document.documentElement.setAttribute('nve-theme', '${theme}');
  </script>

  <style>
    nve-icon {
      outline: 1px solid var(--nve-ref-border-color-muted);
    }
  </style>

  <div nve-layout="row gap:xs">
    <nve-icon name="person"></nve-icon>
    <nve-icon name="person" status="accent"></nve-icon>
    <nve-icon name="person" status="success"></nve-icon>
    <nve-icon name="person" status="warning"></nve-icon>
    <nve-icon name="person" status="danger"></nve-icon>
  </div>

  <div nve-layout="row gap:xs">
    <nve-icon name="person" size="sm"></nve-icon>
    <nve-icon name="person"></nve-icon>
    <nve-icon name="person" size="lg"></nve-icon>
  </div>

  <div nve-layout="row gap:xs">
    <nve-icon name="arrow-stop" direction="left"></nve-icon>
    <nve-icon name="arrow-stop" direction="right"></nve-icon>
    <nve-icon name="arrow" direction="up"></nve-icon>
    <nve-icon name="arrow" direction="down"></nve-icon>
    <nve-icon name="arrow" direction="left"></nve-icon>
    <nve-icon name="arrow" direction="right"></nve-icon>
    <nve-icon name="caret" direction="up"></nve-icon>
    <nve-icon name="caret" direction="down"></nve-icon>
    <nve-icon name="caret" direction="left"></nve-icon>
    <nve-icon name="caret" direction="right"></nve-icon>
    <nve-icon name="chevron" direction="up"></nve-icon>
    <nve-icon name="chevron" direction="down"></nve-icon>
    <nve-icon name="chevron" direction="left"></nve-icon>
    <nve-icon name="chevron" direction="right"></nve-icon>
  </div>

  <div nve-layout="row gap:xs align:wrap" style="max-width: 600px;">
    ${ICON_NAMES.map(i => `<nve-icon name="${i}"></nve-icon>`).join('')}
  </div>

  <div nve-layout="row gap:xs align:wrap" style="max-width: 600px;">
    ${ICON_NAMES_SOLID.map(i => `<nve-icon name="${i}" appearance="solid"></nve-icon>`).join('')}
  </div>
  `;
}
