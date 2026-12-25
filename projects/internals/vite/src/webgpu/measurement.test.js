// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { WebGPUTestRunner, writeWebGPUCheckpoint } from '@internals/vite/webgpu';
import { readRefreshRate } from '@internals/vite/webgpu/browser';

function fixture() {
  const runner = new WebGPUTestRunner();
  const state = { closed: 0, errors: [], initiallyHidden: false };
  const page = {
    bringToFront() {},
    evaluate(fn) {
      return runInNewContext(`(${fn})()`, state);
    }
  };
  runner.load = options => {
    state.document = Object.assign(new EventTarget(), { hidden: state.initiallyHidden });
    return {
      page,
      errors: state.errors,
      observed: options.observeWebGPU,
      close() {
        state.closed++;
      }
    };
  };
  runner.environmentReport = () => ({
    adapter: { vendor: 'apple' },
    browser: { version: '159' },
    powerState: 'AC',
    viewport: { width: 1280, height: 720 },
    devicePixelRatio: 1,
    host: { cpu: 'M5' },
    worktree: { commit: 'current' }
  });
  return { runner, state };
}

test('compares the original browser and hardware across sessions and allows up to 5% refresh drift', async () => {
  const { runner, state } = fixture();
  const { environment, result } = await runner.measure({ observeWebGPU: true }, async session => ({
    refreshHz: 120,
    observed: session.observed
  }));
  assert.equal(result.observed, true);
  assert.equal(environment.refreshHz, 120);
  assert.ok(!('worktree' in environment));
  await runner.measure({ environment }, async () => ({ refreshHz: 126 }));
  for (const refreshHz of [0, NaN, Infinity, 113.9, 126.1]) {
    await assert.rejects(
      runner.measure({ environment }, async () => ({ refreshHz })),
      /refresh/iu
    );
  }
  for (const changed of [
    { adapter: { vendor: 'other' } },
    { browser: {} },
    { viewport: null },
    { devicePixelRatio: 2 },
    { powerState: 'battery' },
    { host: {} }
  ]) {
    await assert.rejects(
      runner.measure({ environment: { ...environment, ...changed } }, async () => ({ refreshHz: 120 })),
      /changed/iu
    );
  }
  assert.equal(state.closed, 13);
});

test('rejects a page that starts hidden or briefly loses visibility during a measurement', async () => {
  for (const hidden of [true, false]) {
    const { runner, state } = fixture();
    state.initiallyHidden = hidden;
    await assert.rejects(
      runner.measure({}, async () => {
        assert.equal(hidden, false);
        state.document.hidden = true;
        state.document.dispatchEvent(new Event('visibilitychange'));
        state.document.hidden = false;
        return { refreshHz: 60 };
      }),
      /hidden/iu
    );
    assert.equal(state.closed, 1);
  }
});

test('closes the session on timeout, page errors, and workload failures', async () => {
  const { runner, state } = fixture();
  await assert.rejects(
    runner.measure({ timeout: 0 }, async () => ({})),
    /positive/u
  );
  await assert.rejects(
    runner.measure({ timeout: 10 }, () => new Promise(() => {})),
    /10 ms/u
  );
  await assert.rejects(
    runner.measure({}, async () => {
      throw new Error('pick failed');
    }),
    /pick failed/u
  );
  await assert.rejects(
    runner.measure({}, async () => {
      state.errors.push('context lost');
      return { refreshHz: 120 };
    }),
    /context lost/u
  );
  assert.equal(state.closed, 3);
});

test('keeps the last complete checkpoint when the next result cannot be saved', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'webgpu-report-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'results.json');
  const rows = [{ name: 'first' }];
  await writeWebGPUCheckpoint(file, { rows });
  await assert.rejects(writeWebGPUCheckpoint(file, { rows, invalid: 1n }), /BigInt/iu);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { rows });
  await writeWebGPUCheckpoint(file, { rows, error: 'timeout' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { rows, error: 'timeout' });
  assert.deepEqual(await readdir(dir), ['results.json']);
});

test('refresh measurement outlasts a short burst of startup jitter and tracks a new display', async t => {
  const previous = globalThis.requestAnimationFrame;
  t.after(() => {
    if (previous) globalThis.requestAnimationFrame = previous;
    else delete globalThis.requestAnimationFrame;
  });
  for (const hz of [60, 120]) {
    let timestamp = 0;
    let frames = 0;
    globalThis.requestAnimationFrame = callback => {
      timestamp += 1000 / (frames++ < 26 ? 127 : hz);
      callback(timestamp);
    };
    assert.ok(Math.abs((await readRefreshRate()) - hz) < 0.01);
  }
});
