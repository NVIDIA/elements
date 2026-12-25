// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { getWebGPUTestMode, WebGPUTestRunner, getWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import type { WebGPUTestSession } from '@internals/vite/webgpu';

interface PixelCoverage {
  readonly minimum: number;
  readonly maximum: number;
  readonly mean: number;
  readonly black: number;
  readonly pixels: number;
}

async function surfacePixels(session: WebGPUTestSession): Promise<PixelCoverage> {
  const png = await session.page.screenshot();
  return session.page.evaluate(async encoded => {
    const image = await createImageBitmap(new Blob([new Uint8Array(encoded)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The coverage probe requires a 2D canvas.');
    context.drawImage(image, 0, 0);
    image.close();
    const bytes = context.getImageData(288, 208, 64, 64).data;
    let minimum = 255;
    let maximum = 0;
    let sum = 0;
    let black = 0;
    for (let index = 0; index < bytes.length; index += 4) {
      const red = bytes[index] ?? 0;
      minimum = Math.min(minimum, red);
      maximum = Math.max(maximum, red);
      sum += red;
      if (red < 10) black += 1;
    }
    return { minimum, maximum, mean: sum / (bytes.length / 4), black, pixels: bytes.length / 4 };
  }, Array.from(png));
}

describe.runIf(getWebGPUTestMode() === 'check')('opaque raster coverage through production shaders', () => {
  const runner = new WebGPUTestRunner({
    projectRoot: resolve(import.meta.dirname, '../../..'),
    harnessPath: 'performance/webgpu/alpha-coverage.html',
    mode: 'check'
  });

  beforeAll(async () => runner.open());
  afterAll(async () => runner.close());

  test('matches point coverage and picks through a square, circle and soft edge', async () => {
    const session = await runner.load({
      profile: 'points',
      viewport: { width: 640, height: 480 },
      observeWebGPU: true
    });
    try {
      await session.call('stylePoints', { size: 64 });
      expect((await surfacePixels(session)).black).toBe(0);
      expect(await session.call('pick', 348, 268)).toBe(true);
      await session.resetObserver();
      await session.call('stylePoints', { shape: 'circle' });
      const hard = await surfacePixels(session);
      expect(hard.black).toBeGreaterThan(800);
      expect(hard.black).toBeLessThan(960);
      expect(await session.call('pick', 348, 268)).toBe(false);
      expect(await session.call('pick', 348, 240)).toBe(true);
      await session.call('stylePoints', { softness: 1 });
      const soft = await surfacePixels(session);
      expect(soft.maximum).toBeGreaterThan(245);
      expect(soft.mean).toBeLessThan(hard.mean * 0.8);
      expect(soft.mean).toBeGreaterThan(hard.mean * 0.25);
      expect(await session.call('pick', 348, 268)).toBe(false);
      expect(await session.call('pick', 348, 240)).toBe(true);
      expect(
        getWebGPUWrites(await session.snapshotObserver(), WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex)
      ).toHaveLength(0);
      await session.call('fade', 0, 1);
      expect(await session.call('pick')).toBe(false);
      expect((await surfacePixels(session)).maximum).toBe(0);
      expect(session.errors).toEqual([]);
    } finally {
      await session.call('teardown');
      await session.close();
    }
  });

  test.each([1, 2])(
    'clamps world diameters in CSS pixels at DPR %i and retains planar pick indices',
    async deviceScaleFactor => {
      const session = await runner.load({
        profile: 'points',
        viewport: { width: 640, height: 480 },
        deviceScaleFactor,
        observeWebGPU: true
      });
      try {
        await session.call('planarPoints');
        await session.resetObserver();
        await session.call('stylePoints', {
          shape: 'circle',
          sizeUnit: 'world',
          size: 0.4,
          sizes: [0.01, 2],
          minSize: 24,
          maxSize: 64
        });
        for (const [index, radius] of [12, 32, 24].entries()) {
          const centerY = 360 - 120 * index;
          expect(await session.call('pointIndex', 320 + radius - 2, centerY)).toBe(index);
          expect(await session.call('pointIndex', 320 + radius + 2, centerY)).toBeNull();
        }
        await session.resetObserver();
        await session.call('stylePoints', { sizes: [2], softness: 0.5 });
        expect(await session.call('pointIndex', 348, 360)).toBe(0);
        expect(await session.call('pointIndex', 348, 240)).toBeNull();
        const snapshot = await session.snapshotObserver();
        expect(getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage)).toHaveLength(0);
        expect(getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.vertex)).toHaveLength(1);
        expect(
          snapshot.buffers.filter(
            buffer => buffer.epoch === snapshot.epoch && buffer.usage & WEBGPU_BUFFER_USAGE.vertex
          )
        ).toHaveLength(0);
        await session.call('stylePoints', { sizes: null, minSize: 64, maxSize: 32 });
        expect(await session.call('pointIndex', 348, 240)).toBe(1);
        expect(session.errors).toEqual([]);
      } finally {
        await session.call('teardown');
        await session.close();
      }
    }
  );

  test.each(['cube', 'compact', 'mesh', 'body', 'heightfield', 'polygon'])(
    'switches %s shading without reallocating, uploading geometry, or changing picks',
    async profile => {
      const session = await runner.load({ profile, viewport: { width: 640, height: 480 }, observeWebGPU: true });
      try {
        const indexBufferUsage = 0x10;
        const indirectBufferUsage = 0x100;
        const geometry = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | indexBufferUsage;
        for (const opacity of [1, 0.5]) {
          await session.call('fade', 1, opacity);
          await session.call('shade', 'lit');
          const lit = await surfacePixels(session);
          expect(lit.minimum).toBeGreaterThan(0);
          expect(await session.call('pick')).toBe(true);
          await session.resetObserver();
          await session.call('shade', 'unlit');
          const snapshot = await session.snapshotObserver();
          expect(snapshot.buffers.filter(buffer => buffer.epoch === snapshot.epoch)).toHaveLength(0);
          expect(getWebGPUWrites(snapshot, geometry, indirectBufferUsage)).toHaveLength(0);
          expect(snapshot.draws.some(draw => draw.method === 'drawIndexedIndirect')).toBe(profile === 'compact');
          const unlit = await surfacePixels(session);
          expect(unlit.mean).toBeGreaterThan(lit.mean + 8);
          if (opacity === 1) expect(unlit.minimum).toBeGreaterThanOrEqual(254);
          else expect(unlit.maximum).toBeLessThan(240);
          expect(await session.call('pick')).toBe(true);
          await session.call('shade', 'lit');
          expect((await surfacePixels(session)).mean).toBeCloseTo(lit.mean, 0);
        }
        expect(session.errors).toEqual([]);
      } finally {
        await session.call('teardown');
        await session.close();
      }
    }
  );

  test.each(['labels', 'currentColor'])('fades %s glyphs without rebuilding the glyph buffer', async profile => {
    const session = await runner.load({ profile, viewport: { width: 640, height: 480 }, observeWebGPU: true });
    try {
      const full = await surfacePixels(session);
      expect(full.maximum).toBeGreaterThan(200);
      await session.resetObserver();
      await session.call('fade', 0.5, 0.5);
      expect(getWebGPUWrites(await session.snapshotObserver(), WEBGPU_BUFFER_USAGE.storage)).toHaveLength(0);
      const faded = await surfacePixels(session);
      expect(faded.maximum).toBeGreaterThan(100);
      expect(faded.maximum).toBeLessThan(180);
      await session.call('fade', 0, 1);
      expect((await surfacePixels(session)).maximum).toBe(0);
      expect(session.errors).toEqual([]);
    } finally {
      await session.call('teardown');
      await session.close();
    }
  });

  test.each(['mesh', 'body', 'cube', 'triangles', 'points', 'lines'])(
    'fades %s through the resolved frame without rewriting geometry or losing pick identity',
    async kind => {
      const session = await runner.load({ profile: kind, viewport: { width: 640, height: 480 }, observeWebGPU: true });
      try {
        const full = await surfacePixels(session);
        const indexBufferUsage = 0x10;
        const geometry = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | indexBufferUsage;
        for (const opacity of [0.5, 0, 1, 0.9999995]) {
          await session.resetObserver();
          await session.call('fade', opacity, opacity);
          expect(getWebGPUWrites(await session.snapshotObserver(), geometry)).toHaveLength(0);
          const pixels = await surfacePixels(session);
          expect(await session.call('pick')).toBe(opacity > 0);
          if (opacity === 0) expect(pixels.maximum).toBe(0);
          else if (opacity === 0.5) {
            expect(pixels.mean).toBeGreaterThan(full.mean * 0.35);
            expect(pixels.mean).toBeLessThan(full.mean * 0.7);
          } else expect(pixels.mean).toBeCloseTo(full.mean, 0);
        }
        await session.call('triggerUpdate', 0.25);
        const source = await surfacePixels(session);
        await session.call('fade', 0.5, 0.5);
        const layered = await surfacePixels(session);
        expect(layered.mean).toBeLessThan(source.mean * 0.8);
        expect(layered.minimum).toBeGreaterThan(0);
        expect(session.errors).toEqual([]);
      } finally {
        await session.call('teardown');
        await session.close();
      }
    }
  );

  test.each(['mesh', 'body', 'cube', 'triangles'])(
    'covers every interior pixel of an opaque %s and preserves partial transparency',
    async kind => {
      const session = await runner.load({ profile: kind, viewport: { width: 640, height: 480 } });
      try {
        const opaque = await surfacePixels(session);
        expect(opaque.black, JSON.stringify(opaque)).toBe(0);
        expect(opaque.minimum).toBeGreaterThan(100);
        expect(opaque.maximum - opaque.minimum).toBeLessThanOrEqual(2);
        await session.call('triggerUpdate', 0.5);
        const partial = await surfacePixels(session);
        expect(partial.black, JSON.stringify(partial)).toBe(0);
        expect(partial.mean).toBeGreaterThan(opaque.mean * 0.4);
        expect(partial.mean).toBeLessThan(opaque.mean * 0.9);
        if (kind === 'mesh') {
          for (const alpha of [0.9999, 0.9999995]) {
            await session.call('triggerUpdate', alpha);
            const nearOpaque = await surfacePixels(session);
            expect(nearOpaque.black, JSON.stringify({ alpha, nearOpaque })).toBe(0);
            expect(nearOpaque.minimum).toBeGreaterThan(100);
          }
        }
        await session.call('triggerUpdate', 0);
        const invisible = await surfacePixels(session);
        expect(invisible.maximum).toBe(0);
        expect(session.errors).toEqual([]);
      } finally {
        await session.call('teardown');
        await session.close();
      }
    }
  );
});
