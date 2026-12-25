// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PerformanceSession } from '@internals/vite/performance';
import { cloudSizes, type CloudScenario } from '../fixtures/playback/cloud-sizes.ts';
import type * as Workload from '../fixtures/playback/workload.ts';
import type { InteractionCounts } from './score.ts';

type PlaybackSession = Pick<PerformanceSession<typeof Workload>, 'call' | 'page'>;
type RGB = [number, number, number];

export interface PlaybackOptions {
  points: number;
  scenario: CloudScenario;
  warmupMs: number;
  durationMs: number;
  samples: InteractionCounts;
  prepared: boolean;
}

export async function measure(
  session: PlaybackSession,
  { points, scenario, warmupMs, durationMs, samples, prepared }: PlaybackOptions
) {
  const visual = await checkScreenshots(session, { points, scenario, prepared });
  const playback = await session.call('sample', {
    prepared,
    warmupMs,
    durationMs,
    samples: points === 1_000_000 ? samples : { camera: 0, pick: 0, seek: 0, scrub: 0 }
  });
  return { ...playback, visual };
}

export async function diagnose(session: PlaybackSession, points: number) {
  const visual = await checkScreenshots(session, { points });
  const timing = await session.call('diagnose');
  return { ...timing, visual };
}

async function checkScreenshots(
  session: PlaybackSession,
  { points, scenario = 'fixed', prepared = false }: { points: number; scenario?: CloudScenario; prepared?: boolean }
) {
  const visual = [];
  const minimumCloudCoverage = points === 100_000 ? 0.4 : 0.75;
  for (const [target, active] of cloudSizes(points, scenario).entries()) {
    visual.push({ active, ...(await checkScreenshot(session, { target, minimumCloudCoverage, prepared })) });
  }
  return visual;
}

async function checkScreenshot(
  session: PlaybackSession,
  options: { target: number; minimumCloudCoverage: number; prepared: boolean }
) {
  const visualProbes = await session.call('visual', options.target, options.prepared);
  const screenshot = await session.page.screenshot({ type: 'png' });
  return session.page.evaluate(
    async ({ png, probes, target, minimumCloudCoverage }) => {
      const bitmap = await globalThis.createImageBitmap(new Blob([Uint8Array.fromBase64(png)], { type: 'image/png' }), {
        colorSpaceConversion: 'none'
      });
      try {
        if (bitmap.width !== 1280 || bitmap.height !== 720) {
          throw new Error(`Unexpected screenshot dimensions: ${bitmap.width} × ${bitmap.height}.`);
        }
        const acquired = new globalThis.OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', {
          willReadFrequently: true
        });
        if (!acquired) throw new Error('A 2D canvas is required for screenshot checks.');
        const context = acquired;
        context.drawImage(bitmap, 0, 0);
        const read = ({ clientX, clientY }: { clientX: number; clientY: number }): RGB => {
          const { data } = context.getImageData(Math.floor(clientX) - 2, Math.floor(clientY) - 2, 5, 5);
          let red = 0;
          let green = 0;
          let blue = 0;
          for (let offset = 0; offset < data.length; offset += 4) {
            red += data[offset] ?? 0;
            green += data[offset + 1] ?? 0;
            blue += data[offset + 2] ?? 0;
          }
          return [Math.round(red / 25), Math.round(green / 25), Math.round(blue / 25)];
        };
        const actual = {
          point: read(probes.point),
          box: read(probes.box),
          stalePoint: read(probes.stalePoint),
          staleBox: read(probes.staleBox),
          pick: read(probes.pick),
          background: read(probes.background)
        };
        const matches = (observed: RGB, expected: readonly number[], tolerance: number) =>
          observed.every((value, index) => Math.abs(value - (expected[index] ?? Number.NaN)) <= tolerance);
        const isBox = ([red, green, blue]: RGB) => red > 90 && red > green * 1.2 && green > blue * 1.2;
        const isPick = ([red, green, blue]: RGB) => green > 90 && green > red * 1.2 && red > blue * 1.2;
        // The central bands exclude the dedicated point, box and depth probes.
        const cloudCoverage = readCoverage(-23, -7);
        const boxCoverage = readCoverage(11, 27);
        const matchesClear = [actual.background, actual.stalePoint, actual.staleBox].every(rgb =>
          matches(rgb, [8, 12, 18], 5)
        );
        const validColors = matches(actual.point, probes.pointRGB, 20) && isBox(actual.box) && isPick(actual.pick);
        if (!validColors || !matchesClear || !hasCoverage()) {
          throw new Error(
            `Screenshot probes failed for resident target ${target}: ${JSON.stringify({ ...actual, cloudCoverage, boxCoverage })}.`
          );
        }
        return { target, ...actual, cloudCoverage, boxCoverage };

        function hasCoverage() {
          return cloudCoverage >= minimumCloudCoverage && boxCoverage >= 0.15 && boxCoverage <= 0.75;
        }

        function readCoverage(from: number, to: number) {
          // The orthographic view maps ten pixels per world unit. The probes reveal the screen Y direction.
          const yDirection = Math.sign(probes.box.clientY - probes.point.clientY);
          const first = probes.pick.clientY + from * 10 * yDirection;
          const last = probes.pick.clientY + to * 10 * yDirection;
          const width = (bitmap.width * 3) / 4;
          const height = Math.abs(to - from) * 10;
          const { data } = context.getImageData(bitmap.width / 8, Math.round(Math.min(first, last)), width, height);
          let occupied = 0;
          let sampled = 0;
          for (let row = 0; row < height; row += 13) {
            for (let column = 0; column < width; column += 11) {
              const offset = (row * width + column) * 4;
              const delta = Math.max(
                Math.abs((data[offset] ?? 0) - actual.background[0]),
                Math.abs((data[offset + 1] ?? 0) - actual.background[1]),
                Math.abs((data[offset + 2] ?? 0) - actual.background[2])
              );
              occupied += Number(delta > 28);
              sampled += 1;
            }
          }
          return occupied / sampled;
        }
      } finally {
        bitmap.close();
      }
    },
    {
      png: screenshot.toString('base64'),
      probes: visualProbes,
      target: options.target,
      minimumCloudCoverage: options.minimumCloudCoverage
    }
  );
}
