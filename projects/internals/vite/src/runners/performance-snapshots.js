// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';

export async function readPerformanceModules(directory) {
  const names = (await readdir(directory, { recursive: true }))
    .filter(name => /\.m?js$/u.test(name))
    .map(name => name.replaceAll(sep, '/'))
    .sort();
  return Promise.all(names.map(async name => [name, await readFile(join(directory, name))]));
}

export function hashPerformanceFiles(files) {
  const hash = createHash('sha256');
  for (const [name, bytes] of files) hash.update(`${name}\0${bytes.length}\0`).update(bytes);
  return hash.digest('hex');
}

export function isPerformanceDigest(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
}

export function readPerformanceSnapshotIdentity(value, source) {
  const { hash, commit, status, dirty, createdAt } = value ?? {};
  if (
    !isPerformanceDigest(hash) ||
    typeof commit !== 'string' ||
    !/^[0-9a-f]{40}$/u.test(commit) ||
    typeof status !== 'string' ||
    dirty !== (status.length !== 0) ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  ) {
    throw new Error(`Invalid build metadata in ${source}.`);
  }
  return { hash, commit, status, dirty, createdAt };
}

export function createPerformanceSnapshotStore({ root, projectRoot, sourceDirectory, snapshotDirectory, readFiles }) {
  validateArtifactPath(snapshotDirectory);
  const builds = join(root, 'builds');

  async function load(hash) {
    if (!isPerformanceDigest(hash)) throw new Error('Expected a complete build SHA-256 hash.');
    const files = await readFiles(join(builds, hash, snapshotDirectory));
    if (hashPerformanceFiles(files) !== hash) throw new Error(`Saved build ${hash} failed its integrity check.`);
    return files;
  }

  async function save(hash, files) {
    await mkdir(builds, { recursive: true });
    const temporary = await mkdtemp(join(builds, '.incoming-'));
    try {
      await writePerformanceFiles(join(temporary, snapshotDirectory), files);
      try {
        await rename(temporary, join(builds, hash));
      } catch (error) {
        if (error.code !== 'EEXIST' && error.code !== 'ENOTEMPTY') throw error;
        await load(hash);
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }

  async function capture() {
    const commit = git(projectRoot, 'rev-parse', 'HEAD').trim();
    const status = git(projectRoot, 'status', '--porcelain=v1').trimEnd();
    const files = await readFiles(sourceDirectory);
    const hash = hashPerformanceFiles(files);
    const identity = { hash, commit, status, dirty: status.length !== 0, createdAt: new Date().toISOString() };
    await save(hash, files);
    return identity;
  }

  async function readPointer(kind) {
    if (kind !== 'capture' && kind !== 'reference') throw new Error(`Unknown performance snapshot pointer: ${kind}`);
    const file = `${kind}.json`;
    return readPerformanceSnapshotIdentity(JSON.parse(await readFile(join(root, file), 'utf8')), file);
  }

  async function captureBaseline() {
    const identity = await capture();
    await writeFileAtomically(join(root, 'capture.json'), `${JSON.stringify(identity, null, 2)}\n`);
    return identity;
  }

  async function promoteReference(hash, verifiedCandidate) {
    const identity = readPerformanceSnapshotIdentity(verifiedCandidate, 'candidate');
    if (identity.hash !== hash) throw new Error('Verified candidate hash differs from the requested build.');
    await load(hash);
    await writeFileAtomically(join(root, 'reference.json'), `${JSON.stringify(identity, null, 2)}\n`);
    return identity;
  }

  return { capture, captureBaseline, load, promoteReference, readPointer };
}

export async function isolatePerformanceFiles(parent, files) {
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, 'pair-'));
  const cleanup = () => rm(root, { recursive: true, force: true });
  try {
    await writePerformanceFiles(root, files);
    return { root, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function writePerformanceCheckpoint(file, report) {
  const contents = JSON.stringify(report);
  if (contents === undefined) throw new TypeError('Expected a JSON-serializable performance checkpoint.');
  await writeFileAtomically(file, contents);
}

async function writePerformanceFiles(directory, files) {
  const names = new Set();
  for (const [name] of files) {
    validateArtifactPath(name);
    if (names.has(name)) throw new Error(`Duplicate performance artifact path: ${name}`);
    names.add(name);
  }
  await mkdir(directory, { recursive: true });
  // Wait for sibling writes before removing a failed snapshot or pair.
  const results = await Promise.allSettled(
    files.map(async ([name, bytes]) => {
      const file = join(directory, name);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
    })
  );
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

function validateArtifactPath(name) {
  if (/[:\\]/u.test(name) || name.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error(`Invalid performance artifact path: ${name}`);
  }
}

async function writeFileAtomically(file, contents) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

function git(projectRoot, ...args) {
  return execFileSync('git', args, { cwd: projectRoot, encoding: 'utf8' });
}
