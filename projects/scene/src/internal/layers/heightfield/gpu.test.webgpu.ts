// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { getWebGPUTestMode, getWebGPUWrites, WEBGPU_BUFFER_USAGE, WebGPUTestRunner } from '@internals/vite/webgpu';

describe.runIf(getWebGPUTestMode() === 'check')('heightfield sample publication', () => {
  const runner = new WebGPUTestRunner({
    projectRoot: resolve(import.meta.dirname, '../../../..'),
    harnessPath: 'performance/webgpu/heightfield.html',
    mode: 'check'
  });

  beforeAll(async () => runner.open());
  afterAll(async () => runner.close());

  test.each(['gpu', 'cpu'])('matches a complete grid after adjacent edits on the %s path', async profile => {
    const session = await runner.load({ profile, viewport: { width: 512, height: 512 }, observeWebGPU: true });
    try {
      const original = await session.page.screenshot();
      await session.resetObserver();
      await session.call('patch');
      const snapshot = await session.snapshotObserver();
      const indexUsage = 0x10;
      expect(getWebGPUWrites(snapshot, indexUsage)).toHaveLength(0);
      expect(snapshot.buffers.filter(buffer => buffer.epoch === snapshot.epoch)).toHaveLength(0);
      if (profile === 'gpu') {
        const spans = getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage).map(({ offset, size }) => [offset, size]);
        const rows = [63, 64, 65, 66].map(row => [(131 * row + 63) * 4, 16]);
        expect(spans).toEqual(rows.flatMap(row => [row, row]));
      }
      const patch = await session.page.screenshot();
      expect(patch.equals(original)).toBe(false);
      expect(await session.call('pick')).toBeCloseTo(0.5, 2);
      await session.call('replace');
      expect((await session.page.screenshot()).equals(patch)).toBe(true);
      await session.resetObserver();
      await session.call('publish');
      const full = await session.snapshotObserver();
      expect(getWebGPUWrites(full, indexUsage)).toHaveLength(0);
      expect(full.buffers.filter(buffer => buffer.epoch === full.epoch)).toHaveLength(0);
      expect((await session.page.screenshot()).equals(original)).toBe(true);
      expect(await session.call('pick')).toBeCloseTo(0, 2);
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });
});
