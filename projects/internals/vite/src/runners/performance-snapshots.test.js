// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  createPerformanceSnapshotStore,
  hashPerformanceFiles,
  isolatePerformanceFiles,
  readPerformanceModules,
  writePerformanceCheckpoint
} from './performance-snapshots.js';

const files = [
  ['chunk.js', Buffer.from('first')],
  ['index.js', Buffer.from('last')]
];
// A saved Scene snapshot used sorted filenames and length-delimited content.
const savedHash = '0849a16a0d92c3fc67e1f00a04447783e746bd4df1f9804888e94259e5bfa6b6';

async function createScratch(t) {
  const root = await mkdtemp(join(tmpdir(), 'elements-performance-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('retains saved hash compatibility and encodes names and content in order', () => {
  assert.equal(hashPerformanceFiles(files), savedHash);
  assert.notEqual(hashPerformanceFiles(files.toReversed()), savedHash);
  assert.notEqual(hashPerformanceFiles([['other.js', files[0][1]], files[1]]), savedHash);
});

test('includes nested production modules in the snapshot digest and excludes source maps', async t => {
  const root = await createScratch(t);
  await mkdir(join(root, 'chunks'));
  await writeFile(join(root, 'chunks/worker.mjs'), 'one');
  await writeFile(join(root, 'index.js'), 'two');
  await writeFile(join(root, 'index.js.map'), 'source map');
  const original = await readPerformanceModules(root);
  assert.deepEqual(
    original.map(([name]) => name),
    ['chunks/worker.mjs', 'index.js']
  );
  await writeFile(join(root, 'chunks/worker.mjs'), 'three');
  assert.notEqual(hashPerformanceFiles(await readPerformanceModules(root)), hashPerformanceFiles(original));
});

test('reads an existing capture and updates the verified reference only on explicit promotion', async t => {
  const root = await createScratch(t);
  const sourceDirectory = join(root, 'production');
  const saved = join(root, 'builds', savedHash, 'bundles');
  const snapshots = createPerformanceSnapshotStore({
    root,
    projectRoot: import.meta.dirname,
    sourceDirectory,
    snapshotDirectory: 'bundles',
    async readFiles(directory) {
      const names = (await readdir(directory)).sort();
      return Promise.all(names.map(async name => [name, await readFile(join(directory, name))]));
    }
  });
  const capture = {
    hash: savedHash,
    commit: 'a'.repeat(40),
    status: ' M local.ts',
    dirty: true,
    createdAt: '2026-12-01T12:00:00.000Z'
  };

  await mkdir(saved, { recursive: true });
  await mkdir(sourceDirectory);
  await Promise.all(files.map(([name, bytes]) => writeFile(join(saved, name), bytes)));
  await writeFile(join(root, 'capture.json'), JSON.stringify(capture));
  await writeFile(join(sourceDirectory, 'index.js'), 'current');

  assert.deepEqual(await snapshots.readPointer('capture'), capture);
  assert.deepEqual(await snapshots.load(capture.hash), files);
  const [first, second] = await Promise.all([snapshots.capture(), snapshots.capture()]);
  assert.equal(first.hash, second.hash);
  assert.notEqual(first.hash, capture.hash);
  assert.match(first.commit, /^[a-f0-9]{40}$/u);
  assert.equal(first.dirty, first.status.length !== 0);
  assert.deepEqual(await snapshots.readPointer('capture'), capture);
  await assert.rejects(snapshots.readPointer('reference'), { code: 'ENOENT' });
  await snapshots.promoteReference(first.hash, first);
  assert.deepEqual(await snapshots.readPointer('reference'), first);

  await rm(join(saved, 'chunk.js'));
  await assert.rejects(snapshots.promoteReference(capture.hash, capture), /integrity/u);
  assert.deepEqual(await snapshots.readPointer('reference'), first);
  const newCapture = await snapshots.captureBaseline();
  assert.equal(newCapture.hash, first.hash);
  assert.deepEqual(await snapshots.readPointer('capture'), newCapture);
  assert.deepEqual(await snapshots.readPointer('reference'), first);
  assert.deepEqual((await readdir(join(root, 'builds'))).sort(), [capture.hash, first.hash].sort());
});

test('cleans up isolated files, including after a partial staging failure', async t => {
  const root = await createScratch(t);
  const module = Buffer.from('fixture code');
  const paths = ['baseline/fixture.js', 'candidate/fixture.js'];
  const isolated = await isolatePerformanceFiles(
    root,
    paths.map(path => [path, module])
  );
  for (const path of paths) assert.deepEqual(await readFile(join(isolated.root, path)), module);
  await isolated.cleanup();
  await isolated.cleanup();

  await assert.rejects(isolatePerformanceFiles(root, [['../escape.js', module]]), /artifact path/u);
  await assert.rejects(
    isolatePerformanceFiles(root, [
      ['collision', module],
      ['collision/module.js', module],
      ['elsewhere/module.js', module]
    ]),
    /EISDIR|EEXIST|ENOTDIR/u
  );
  assert.deepEqual(await readdir(root), []);
});

test('keeps completed rows readable when a replacement checkpoint fails', async t => {
  const root = await createScratch(t);
  const file = join(root, 'results.json');
  const rows = [{ side: 'baseline', samples: [8, 12, 10] }];
  await writePerformanceCheckpoint(file, { rows });
  await assert.rejects(writePerformanceCheckpoint(file, { rows, invalid: 1n }), /BigInt/u);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { rows });

  await writePerformanceCheckpoint(file, { rows, error: 'setup failed' });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { rows, error: 'setup failed' });
  assert.deepEqual(await readdir(root), ['results.json']);
});
