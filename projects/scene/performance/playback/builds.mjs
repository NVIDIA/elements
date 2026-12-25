// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const projectRoot = resolve(import.meta.dirname, '../..');
export const perfRoot = join(projectRoot, '.webgpu/perf');
export const playbackDirectory = 'performance/playback';
const buildsRoot = join(perfRoot, 'builds');
const sourceBundle = join(projectRoot, 'dist/bundles');
const harnessFiles = [
  'index.html',
  'workload.js',
  'fixtures.js',
  'diagnostic.js',
  'lookahead.js',
  'cloud-sizes.js',
  'labels.html',
  'labels.js',
  'label-text.js',
  'scattered.html',
  'scattered.js',
  'trajectories.html',
  'trajectories.js',
  'markers.js',
  'box-patterns.js',
  'browser.js'
];

export async function capture() {
  const metadata = await buildSnapshot();
  await writePointer('capture', metadata);
  return metadata;
}

export async function resolveBuilds(mode) {
  const kind = mode === 'reference' ? 'reference' : 'capture';
  const calibration = mode === 'calibrate';
  const savedMetadata = mode === 'diagnose' || calibration ? undefined : await readPointer(kind);
  const savedBundle = savedMetadata && (await readSnapshot(savedMetadata.hash));
  const candidateMetadata = await buildSnapshot();
  const candidateBundle = await readSnapshot(candidateMetadata.hash);
  const baselineMetadata = calibration ? candidateMetadata : savedMetadata;
  const baselineBundle = calibration ? candidateBundle : savedBundle;
  const harness = await Promise.all(
    harnessFiles.map(async file => [file, await readFile(join(import.meta.dirname, file))])
  );
  // The isolated pages also import the shared refresh sampler through Vite.
  const browser = '@internals/vite/webgpu/browser';
  const browserSource = await readFile(new URL(import.meta.resolve(browser)));
  const runRoot = await mkdtemp(join(perfRoot, 'pair-'));
  const cleanup = () => rm(runRoot, { recursive: true, force: true });
  try {
    const baselineRoot = join(runRoot, 'baseline');
    const candidateRoot = join(runRoot, 'candidate');
    await finishWrites([
      baselineBundle && stageRunnerRoot(baselineRoot, harness, baselineBundle),
      stageRunnerRoot(candidateRoot, harness, candidateBundle)
    ]);
    return {
      ...(baselineMetadata && { baseline: { ...baselineMetadata, root: baselineRoot } }),
      candidate: { ...candidateMetadata, root: candidateRoot },
      harnessHash: hashBundle([...harness, [browser, browserSource]]),
      cleanup
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function promote(hash, verifiedCandidate) {
  const candidate = buildIdentity(verifiedCandidate, 'candidate');
  if (candidate.hash !== hash) throw new Error('Verified candidate hash differs from the requested build.');
  await readSnapshot(hash);
  await writePointer('reference', candidate);
  return candidate;
}

async function buildSnapshot() {
  const commit = git('rev-parse', 'HEAD').trim();
  const status = git('status', '--porcelain=v1').trimEnd();
  const bundle = await readBundle(sourceBundle);
  const metadata = {
    hash: hashBundle(bundle),
    commit,
    status,
    dirty: status.length !== 0,
    createdAt: new Date().toISOString()
  };
  await saveSnapshot(metadata, bundle);
  return metadata;
}

async function saveSnapshot(metadata, bundle) {
  await mkdir(buildsRoot, { recursive: true });
  const temporary = await mkdtemp(join(buildsRoot, '.incoming-'));
  try {
    await writeFiles(join(temporary, 'bundles'), bundle);
    try {
      await rename(temporary, join(buildsRoot, metadata.hash));
    } catch (error) {
      if (error.code !== 'EEXIST' && error.code !== 'ENOTEMPTY') throw error;
      await readSnapshot(metadata.hash);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function readSnapshot(hash) {
  if (!isDigest(hash)) throw new Error('Expected a complete Scene build SHA-256 hash.');
  const bundle = await readBundle(join(buildsRoot, hash, 'bundles'));
  if (hashBundle(bundle) !== hash) throw new Error(`Saved Scene build ${hash} failed its integrity check.`);
  return bundle;
}

async function readBundle(directory) {
  const filenames = (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
    .map(entry => entry.name)
    .sort();
  if (!filenames.includes('index.js')) throw new Error(`Missing production Scene bundle in ${directory}.`);
  return Promise.all(filenames.map(async name => [name, await readFile(join(directory, name))]));
}

function hashBundle(bundle) {
  const hash = createHash('sha256');
  for (const [name, bytes] of bundle) hash.update(`${name}\0${bytes.length}\0`).update(bytes);
  return hash.digest('hex');
}

async function stageRunnerRoot(root, harness, bundle) {
  await finishWrites([
    writeFiles(join(root, playbackDirectory), harness),
    writeFiles(join(root, 'dist/bundles'), bundle)
  ]);
}

async function writeFiles(directory, files) {
  await mkdir(directory, { recursive: true });
  await finishWrites(files.map(([name, bytes]) => writeFile(join(directory, name), bytes)));
}

// Wait for sibling writes before removing a failed snapshot or pair.
async function finishWrites(writes) {
  const results = await Promise.allSettled(writes);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

async function readPointer(kind) {
  const file = `${kind}.json`;
  try {
    return buildIdentity(JSON.parse(await readFile(join(perfRoot, file), 'utf8')), file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const command = kind === 'reference' ? 'promote <verify-run-id>' : 'capture';
    throw new Error(`Missing the saved Scene ${kind}. Run pnpm run webgpu:perf -- ${command} first.`, { cause: error });
  }
}

export function isDigest(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
}

export function buildIdentity(metadata, source) {
  const { hash, commit, status, dirty, createdAt } = metadata ?? {};
  if (
    !isDigest(hash) ||
    typeof commit !== 'string' ||
    !/^[0-9a-f]{40}$/u.test(commit) ||
    typeof status !== 'string' ||
    dirty !== (status.length !== 0) ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  ) {
    throw new Error(`Invalid Scene build metadata in ${source}.`);
  }
  return { hash, commit, status, dirty, createdAt };
}

async function writePointer(kind, metadata) {
  const temporary = await mkdtemp(join(perfRoot, '.pointer-'));
  try {
    const pointer = join(temporary, `${kind}.json`);
    await writeFile(pointer, serialize(metadata));
    await rename(pointer, join(perfRoot, `${kind}.json`));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function serialize(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function git(...args) {
  return execFileSync('git', args, { cwd: projectRoot, encoding: 'utf8' });
}
