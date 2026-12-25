// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { build } from 'vite';

import { readRefreshRate } from '../webgpu/browser.js';
import { BrowserTestRunner, pageHTML, withCleanup, withDeadline } from './browser-session.js';
import { hashPerformanceFiles, readPerformanceModules, writePerformanceCheckpoint } from './performance-snapshots.js';
import { WebGPUTestRunner } from './webgpu.js';

export async function buildPerformanceFixtures({ entries, production = {} }) {
  if (!entries.length || new Set(entries.map(file => basename(file))).size !== entries.length) {
    throw new Error('Provide distinct performance fixture entry names.');
  }
  const result = await build({
    configFile: false,
    base: './',
    publicDir: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'performance-production-imports',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(production, id)) return { id: production[id], external: 'absolute' };
        }
      }
    ],
    build: {
      target: 'esnext',
      write: false,
      minify: false,
      rolldownOptions: {
        input: entries,
        preserveEntrySignatures: 'strict',
        output: { format: 'es', entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' }
      }
    }
  });
  const files = result.output
    .map(chunk => {
      if (chunk.type !== 'chunk') throw new Error('Unexpected fixture asset ' + chunk.fileName);
      return [chunk.fileName, Buffer.from(chunk.code)];
    })
    .sort(([left], [right]) => left.localeCompare(right, 'en'));
  return { files, hash: hashPerformanceFiles([['index.html', Buffer.from(pageHTML)], ...files]) };
}

export function performanceFixture(path) {
  if (!path.endsWith('.ts')) throw new Error('Expected a TypeScript fixture entry.');
  return { path };
}

async function readProductionFiles(production) {
  const imports = Object.values(production);
  const directory = imports.every(id => id.startsWith('/dist/bundles/')) ? '/dist/bundles' : '/dist';
  const files = imports.length ? await readPerformanceModules(resolve('.' + directory)) : [];
  const modules = new Map(files.map(([name, bytes]) => [directory + '/' + name, bytes]));
  for (const id of imports) {
    if (!modules.has(id)) throw new Error('Missing production module ' + id);
  }
  return { modules, hash: hashPerformanceFiles(files) };
}

async function createRunner(options, report) {
  const entry = resolve(options.fixture.path);
  const production = options.production ?? {};
  const { files, hash } = await buildPerformanceFixtures({ entries: [entry], production });
  report.workloadHash = hash;
  const artifacts = await readProductionFiles(production);
  report.productionHash = artifacts.hash;
  const modules = new Map(files.map(([name, bytes]) => ['/__fixture/' + name, bytes]));
  for (const [id, bytes] of artifacts.modules) modules.set(id, bytes);
  const fixture = '__fixture/' + basename(entry, '.ts') + '.js';
  if (options.webgpu) return new WebGPUTestRunner({ mode: 'measure', fixture, modules });
  return new BrowserTestRunner({ fixture, modules, launch: { headless: true } });
}

function verifyOptions({ name, rounds = 1, warmup = 0, units, timing, validate }) {
  if (typeof name !== 'string' || !/^[a-z0-9-]+$/u.test(name) || !units || !timing || typeof validate !== 'function') {
    throw new Error('Supply a workload name, units, timing boundary, and output validator.');
  }
  if (!Number.isSafeInteger(rounds) || rounds < 1 || !Number.isSafeInteger(warmup) || warmup < 0) {
    throw new RangeError('Expected positive rounds and nonnegative warmup counts.');
  }
}

async function collectRound(runner, options, report, observed) {
  const { environment, result, worktree } = await runner.measure(
    {
      environment: report.environment,
      observeWebGPU: observed,
      profile: options.profile,
      timeout: options.timeout
    },
    async session => {
      const refreshHz = await session.page.evaluate(readRefreshRate);
      for (let index = 0; index < report.warmup; index++) {
        const warmup = await options.measure(session, observed);
        if (warmup == null) throw new Error('Missing warmup measurement.');
        await options.validate(warmup, observed);
      }
      if (observed && report.warmup) await session.resetObserver();
      const sample = await options.measure(session, observed);
      if (sample == null) throw new Error('Missing workload measurement.');
      checkSample(sample);
      return { sample, refreshHz };
    }
  );
  report.environment ??= environment;
  report.worktree ??= worktree;
  return result.sample;
}

function checkSample(sample) {
  JSON.stringify(sample, (key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value))
      throw new TypeError('Expected finite performance samples.');
    if (['bigint', 'function', 'symbol'].includes(typeof value))
      throw new TypeError('Expected JSON-compatible performance samples.');
    return value;
  });
}

function validateResult(options, sample, observed) {
  const timeout = options.timeout ?? 90_000;
  return withDeadline(Promise.resolve(options.validate(sample, observed)), timeout, 'Workload validation timed out.');
}

async function collect(options, report, save) {
  const runner = await createRunner(options, report);
  await withCleanup(
    async () => {
      await runner.open();
      for (let i = 0; i < report.rounds; i++) {
        const sample = await collectRound(runner, options, report, false);
        report.samples.push(sample);
        await save();
        await validateResult(options, sample, false);
        if (options.webgpu === 'observe') {
          const observation = await collectRound(runner, options, report, true);
          report.observations.push(observation);
          await save();
          await validateResult(options, observation, true);
        }
      }
    },
    () => runner.close()
  );
}

export async function runPerformance(options) {
  verifyOptions(options);
  const { name, timing, units, rounds = 1, warmup = 0 } = options;
  const directory = 'coverage/performance/runs';
  await mkdir(directory, { recursive: true });
  const path = join(directory, name + '-' + randomUUID() + '.json');
  const report = {
    name,
    profile: options.profile,
    timing,
    units,
    rounds,
    warmup,
    samples: [],
    observations: [],
    path,
    status: 'running'
  };
  const save = () => writePerformanceCheckpoint(path, report);
  return withCleanup(async () => {
    try {
      await collect(options, report, save);
      report.status = 'passed';
      return report;
    } catch (error) {
      report.status = 'failed';
      report.error = String(error);
      throw error;
    }
  }, save);
}
