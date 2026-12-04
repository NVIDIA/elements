// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, test } from 'vitest';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';

import { ViewportDetailSet } from '@nvidia-elements/viewport/detailset';

import type { BenchFnOptions, BenchRunOptions } from 'vitest';
import type { ViewportDetail } from '@nvidia-elements/viewport/detailset';
import type { Viewport } from '@nvidia-elements/viewport/viewport';

import '@nvidia-elements/viewport/detailset/define.js';

const zoomsPerSample = 20;

describe(ViewportDetailSet.metadata.tag, () => {
  for (const count of [100, 1_000]) {
    describe(`${count} detailsets with 12 in view`, () => {
      let fixture: HTMLElement;
      let viewport: Viewport;
      let visibleSets: ViewportDetailSet[];
      let visibleDetails: ViewportDetail[];

      const runOptions = {
        iterations: 10,
        throws: true,
        time: 500,
        warmupIterations: 5,
        warmupTime: 100,
        teardown() {
          removeFixture(fixture);
        }
      } satisfies BenchRunOptions;

      function createOptions(descendants = 20): BenchFnOptions {
        return {
          async beforeAll() {
            fixture = await createFixture(html`
              <nve-viewport scale="0.55" style="position:fixed;inset:0;width:1000px;height:600px"></nve-viewport>
            `);
            viewport = required(fixture.querySelector('nve-viewport'), 'Missing benchmark viewport.');
            const sets = Array.from({ length: count }, (_, index) => {
              const set = document.createElement('nve-viewport-detailset');
              const left = index < 12 ? (index % 4) * 220 : 20_000 + index * 220;
              const top = index < 12 ? Math.floor(index / 4) * 160 : 0;
              set.style.cssText = `left:${left}px;top:${top}px;width:200px;height:140px`;

              for (const slot of ['overview', 'reduced', '']) {
                const detail = document.createElement('nve-viewport-detail');
                detail.slot = slot;
                detail.innerHTML = '<span>Sample</span>'.repeat(descendants);
                set.append(detail);
              }
              return set;
            });
            viewport.append(...sets);
            visibleSets = sets.slice(0, 12);
            visibleDetails = visibleSets.flatMap(set => Array.from(set.querySelectorAll('nve-viewport-detail')));

            await elementIsStable(viewport);
            await Promise.all(sets.map(set => elementIsStable(set)));
            const details = Array.from(viewport.querySelectorAll('nve-viewport-detail'));

            // Verify both endpoints before timing so intersection changes cannot substitute for detail changes.
            for (const scale of [0.45, 0.6, 0.55]) {
              viewport.scale = scale;
              await elementIsStable(viewport);
              await expect.poll(() => details.filter(detail => detail.eligible).length).toBe(12);
              const chosen: ViewportDetail[] = visibleSets.map(set =>
                required(set.querySelector(scale < 0.5 ? '[slot="reduced"]' : '[slot=""]'), 'Missing detail.')
              );
              await expect.poll(() => chosen.every(detail => detail.eligible)).toBe(true);
              expect(chosen.every(detail => detail.detailLevel === (scale < 0.5 ? 'reduced' : 'full'))).toBe(true);
            }

            await Promise.all(details.map(detail => elementIsStable(detail)));
          }
        };
      }

      test('zooms within one detail level', async ({ bench }) => {
        await bench('zooms within one detail level', createOptions(), async () => {
          for (let index = 0; index < zoomsPerSample; index++) {
            viewport.scale = viewport.scale === 0.55 ? 0.6 : 0.55;
            await elementIsStable(viewport);
            await Promise.all(visibleSets.map(set => elementIsStable(set)));
            await Promise.all(visibleDetails.map(detail => elementIsStable(detail)));
          }
        }).run(runOptions);
      });

      test('zooms across a detail threshold', async ({ bench }) => {
        await bench('zooms across a detail threshold', createOptions(), async () => {
          for (let index = 0; index < zoomsPerSample; index++) {
            viewport.scale = viewport.scale === 0.55 ? 0.45 : 0.55;
            await elementIsStable(viewport);
            await Promise.all(visibleSets.map(set => elementIsStable(set)));
            await Promise.all(visibleDetails.map(detail => elementIsStable(detail)));
          }
        }).run(runOptions);
      });

      test('zooms within one detail level with 200 descendants per representation', async ({ bench }) => {
        await bench(
          'zooms within one detail level with 200 descendants per representation',
          createOptions(200),
          async () => {
            for (let index = 0; index < zoomsPerSample; index++) {
              viewport.scale = viewport.scale === 0.55 ? 0.6 : 0.55;
              await elementIsStable(viewport);
              await Promise.all(visibleSets.map(set => elementIsStable(set)));
              await Promise.all(visibleDetails.map(detail => elementIsStable(detail)));
            }
          }
        ).run(runOptions);
      });
    });
  }
});
