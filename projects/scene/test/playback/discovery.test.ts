// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { matchesGlob } from 'node:path';
import { loadConfigFromFile } from 'vite';
import { test } from 'vitest';
import type { ViteUserConfig } from 'vitest/config';

async function discover(suite: string, mode = 'test') {
  const config = await loadConfigFromFile({ command: 'serve', mode }, `vitest.${suite}.ts`);
  const resolved: ViteUserConfig | undefined = config?.config;
  const patterns = resolved?.test?.include;
  assert.ok(patterns && patterns.length, `Missing include patterns for ${suite}`);
  return (file: string) => patterns.some(pattern => matchesGlob(file, pattern.replace(/^\.\//u, '')));
}

test('each sibling suite selects its own files and ignores sustained timing', async () => {
  for (const suite of ['config', 'axe', 'lighthouse', 'visual', 'ssr', 'webgpu', 'node']) {
    const selects = await discover(suite);
    const suffix = suite === 'config' ? '' : `.${suite}`;
    assert.ok(selects(suite === 'node' ? 'test/playback/run.test.ts' : `src/scene/scene.test${suffix}.ts`));
    assert.equal(selects('src/scene/scene.test.performance.ts'), false);
  }
});

test('only the explicit WebGPU shortcut limits performance discovery to matrix and mesh timing', async () => {
  const all = await discover('performance');
  const shortcut = await discover('performance', 'webgpu-measure');
  for (const file of ['src/index.test.performance.ts', 'src/internal/layers/mesh/processing.test.performance.ts']) {
    assert.ok(all(file));
    assert.ok(shortcut(file));
  }
  assert.ok(all('src/labels/labels.test.performance.ts'));
  assert.equal(shortcut('src/labels/labels.test.performance.ts'), false);
});
