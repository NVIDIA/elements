// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { cloudSizes } from './cloud-sizes.js';

export async function measure(session, { points, scenario, warmupMs, durationMs, samples, prepared }) {
  const visual = await checkScreenshots(session, points, scenario, prepared);
  const playback = await session.call('sample', {
    prepared,
    warmupMs,
    durationMs,
    samples: points === 1_000_000 ? samples : { camera: 0, pick: 0, seek: 0, scrub: 0 }
  });
  if (session.errors.length > 0) throw new Error(session.errors.join('\n'));
  return { ...playback, visual };
}

export async function diagnose(session, points) {
  const visual = await checkScreenshots(session, points);
  const timing = await session.call('diagnose');
  if (session.errors.length > 0) throw new Error(session.errors.join('\n'));
  return { ...timing, visual };
}

async function checkScreenshots(session, points, scenario = 'fixed', prepared = false) {
  const visual = [];
  const minimumCloudCoverage = points === 100_000 ? 0.4 : 0.75;
  for (const [target, active] of cloudSizes(points, scenario).entries()) {
    visual.push({ active, ...(await checkScreenshot(session, target, minimumCloudCoverage, prepared)) });
  }
  return visual;
}

async function checkScreenshot(session, target, minimumCloudCoverage, prepared) {
  const probes = await session.call('visual', target, prepared);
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
        const context = new globalThis.OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', {
          willReadFrequently: true
        });
        context.drawImage(bitmap, 0, 0);
        const read = ({ clientX, clientY }) => {
          const { data } = context.getImageData(Math.floor(clientX) - 2, Math.floor(clientY) - 2, 5, 5);
          const total = [0, 0, 0];
          for (let offset = 0; offset < data.length; offset += 4) {
            for (let channel = 0; channel < total.length; channel += 1) total[channel] += data[offset + channel];
          }
          return total.map(value => Math.round(value / 25));
        };
        const actual = {
          point: read(probes.point),
          box: read(probes.box),
          stalePoint: read(probes.stalePoint),
          staleBox: read(probes.staleBox),
          pick: read(probes.pick),
          background: read(probes.background)
        };
        const matches = (actual, expected, tolerance) =>
          actual.every((value, index) => Math.abs(value - expected[index]) <= tolerance);
        const isBox = ([red, green, blue]) => red > 90 && red > green * 1.2 && green > blue * 1.2;
        const isPick = ([red, green, blue]) => green > 90 && green > red * 1.2 && red > blue * 1.2;
        // The central bands exclude the dedicated point, box and depth probes.
        const cloudCoverage = readCoverage(-23, -7);
        const boxCoverage = readCoverage(11, 27);
        if (
          !matches(actual.point, probes.pointRGB, 20) ||
          !isBox(actual.box) ||
          !isPick(actual.pick) ||
          ![actual.background, actual.stalePoint, actual.staleBox].every(rgb => matches(rgb, [8, 12, 18], 5)) ||
          cloudCoverage < minimumCloudCoverage ||
          boxCoverage < 0.15 ||
          boxCoverage > 0.75
        ) {
          throw new Error(
            `Screenshot probes failed for resident target ${target}: ${JSON.stringify({ ...actual, cloudCoverage, boxCoverage })}.`
          );
        }
        return { target, ...actual, cloudCoverage, boxCoverage };

        function readCoverage(from, to) {
          // The orthographic view maps ten pixels per world unit. The probes reveal the screen Y direction.
          const yDirection = Math.sign(probes.box.clientY - probes.point.clientY);
          const first = probes.pick.clientY + from * 10 * yDirection;
          const last = probes.pick.clientY + to * 10 * yDirection;
          const width = (bitmap.width * 3) / 4;
          const height = Math.abs(to - from) * 10;
          const { data } = context.getImageData(bitmap.width / 8, Math.round(Math.min(first, last)), width, height);
          let occupied = 0;
          let sampled = 0;
          for (let y = 0; y < height; y += 13) {
            for (let x = 0; x < width; x += 11) {
              const offset = (y * width + x) * 4;
              const delta = Math.max(
                Math.abs(data[offset] - actual.background[0]),
                Math.abs(data[offset + 1] - actual.background[1]),
                Math.abs(data[offset + 2] - actual.background[2])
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
    { png: screenshot.toString('base64'), probes, target, minimumCloudCoverage }
  );
}
