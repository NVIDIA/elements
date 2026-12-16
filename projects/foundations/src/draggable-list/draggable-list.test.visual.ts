// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, test } from 'vitest';

import { visualRunner, ssrRunner } from '@internals/vite';
import '@nvidia-elements/foundations/draggable-list/define.js';

function insertionMarkersTemplate(theme: '' | 'dark' = '') {
  return `
      <div style="display:flex;flex-direction:column;gap:12px;width:300px">
        <nve-draggable-list><button nve-draggable="active">••• •••</button><button nve-draggable="native active lifted">••• •••</button><button nve-draggable="before target">••• •••</button><button nve-draggable="after target">••• •••</button><button nve-draggable="dropzone append target">••• •••</button></nve-draggable-list>
        <nve-draggable-list nve-draggable="dropzone append target" style="min-height:40px"></nve-draggable-list>
      </div>
      <div dir="rtl" style="display:flex;gap:12px;margin-top:24px">
        <nve-draggable-list orientation="horizontal"><button nve-draggable="before target">••• •••</button><button nve-draggable="after target">••• •••</button></nve-draggable-list>
        <nve-draggable-list orientation="horizontal" nve-draggable="dropzone append target" style="width:80px;min-height:24px"></nve-draggable-list>
      </div>
      <script type="module">
        import '@nvidia-elements/foundations/draggable-list/define.js';
        document.documentElement.setAttribute('nve-theme', '${theme}');
      </script>`;
}

describe('draggable list visual', () => {
  test('should show insertion markers in the light theme', async () => {
    const report = await visualRunner.render('draggable-list', insertionMarkersTemplate());
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('should show insertion markers in the dark theme', async () => {
    const report = await visualRunner.render('draggable-list.dark', insertionMarkersTemplate('dark'));
    expect(report.maxDiffPercentage).toBeLessThan(1);
  });

  test('supports real native dragging and keyboard activation after hydration', async () => {
    const markup = await ssrRunner.render(
      html`<nve-draggable-list><button>•</button><button>••</button><button>•••</button></nve-draggable-list>`
    );
    await visualRunner.inspect(
      'draggable-list.interactions',
      `${markup}
      <style>nve-draggable-list{--gap:16px;width:200px}button{height:40px}</style>
      <script>
        window.serverItem = document.querySelector('button');
        window.serverSlot = document.querySelector('nve-draggable-list').shadowRoot.querySelector('slot');
      </script>
      <script type="module">
        import '@lit-labs/ssr-client/lit-element-hydrate-support.js';
        import '@nvidia-elements/foundations/draggable-list/define.js';
        const list = document.querySelector('nve-draggable-list');
        list.addEventListener('draggable-drop', ({detail}) => {
          const {source,target,placement}=detail;
          target.insertAdjacentElement(placement==='after'?'afterend':'beforebegin',source);
        });
        await list.updateComplete;
        document.body.dataset.ready='true';
      </script>`,
      async page => {
        await page.waitForFunction(() => document.body.dataset.ready === 'true');
        expect(
          await page.evaluate(
            () =>
              document.querySelector('button') === Reflect.get(window, 'serverItem') &&
              document.querySelector('nve-draggable-list')!.shadowRoot!.querySelector('slot') ===
                Reflect.get(window, 'serverSlot')
          )
        ).toBe(true);
        const source = page.getByRole('button', { name: '•', exact: true });
        const destination = page.getByRole('button', { name: '•••', exact: true });
        const listContent = page.locator('nve-draggable-list [internal-host]');
        const bounds = await source.boundingBox();
        const target = await destination.boundingBox();
        if (!bounds || !target) throw new Error('The drag source and destination must be visible');
        await page.mouse.move(bounds.x + 10, bounds.y + 10);
        await page.mouse.down();
        await page.mouse.move(target.x + 10, target.y + 35, { steps: 5 });
        try {
          await expect.poll(() => source.evaluate(item => getComputedStyle(item).opacity)).toBe('0');
          expect(await source.boundingBox()).toEqual(bounds);
          expect(
            await listContent.evaluate(content => {
              const { height, width } = getComputedStyle(content, '::after');
              return { height: parseFloat(height), width: parseFloat(width) };
            })
          ).toEqual({ height: bounds.height, width: bounds.width });
        } finally {
          await page.mouse.up();
        }
        expect(await source.evaluate(item => getComputedStyle(item).opacity)).toBe('1');
        expect(await listContent.evaluate(content => getComputedStyle(content, '::after').width)).toBe('0px');
        expect(await page.locator('button').allTextContents()).toEqual(['••', '•••', '•']);
        await page.getByRole('button', { name: '•', exact: true }).focus();
        await page.keyboard.press('Space');
        await page.keyboard.press('Home');
        await page.keyboard.press('Enter');
        expect(await page.locator('button').allTextContents()).toEqual(['•', '••', '•••']);
      }
    );
  });
});
