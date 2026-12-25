// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { join, resolve } from 'node:path';

import { buildPerformanceFixtures } from '@internals/vite/performance';
import {
  type PerformanceFile,
  type PerformanceFiles,
  createPerformanceSnapshotStore,
  isolatePerformanceFiles,
  readPerformanceModules
} from '@internals/vite/runners/performance-snapshots.js';

export {
  isPerformanceDigest as isDigest,
  readPerformanceSnapshotIdentity as buildIdentity
} from '@internals/vite/runners/performance-snapshots.js';

const projectRoot = resolve(import.meta.dirname, '../..');
export const perfRoot = join(projectRoot, '.webgpu/perf');
export const playbackDirectory = 'test/fixtures/playback';
const bundleDirectory = 'dist/bundles';
export const playbackFixtures = {
  playback: 'workload',
  labels: 'labels',
  scattered: 'scattered',
  markers: 'scattered',
  trajectories: 'trajectories'
} as const;
const fixtureEntries = [...new Set(Object.values(playbackFixtures))].map(name =>
  join(projectRoot, playbackDirectory, `${name}.ts`)
);
const snapshots = createPerformanceSnapshotStore({
  root: perfRoot,
  projectRoot,
  sourceDirectory: join(projectRoot, bundleDirectory),
  snapshotDirectory: 'bundles',
  readFiles: readSceneBundle
});

export const capture = snapshots.captureBaseline;
export const promote = snapshots.promoteReference;

export async function resolveBuilds(mode: string) {
  const kind = mode === 'reference' ? 'reference' : 'capture';
  const calibration = mode === 'calibrate';
  const saved = mode === 'diagnose' || calibration ? undefined : await readPointer(kind);
  const savedBundle = saved && (await snapshots.load(saved.hash));
  const candidate = await snapshots.capture();
  const candidateBundle = await snapshots.load(candidate.hash);
  const baseline = calibration ? candidate : saved;
  const baselineBundle = calibration ? candidateBundle : savedBundle;
  const { files, hash } = await buildPerformanceFixtures({
    entries: fixtureEntries,
    production: { '@nvidia-elements/scene/bundle.js': `/${bundleDirectory}/index.js` }
  });
  const staged = stageBuildFiles('candidate', candidateBundle, files);
  if (baselineBundle) staged.push(...stageBuildFiles('baseline', baselineBundle, files));
  const { root, cleanup } = await isolatePerformanceFiles(perfRoot, staged);
  return {
    baseline: baseline && { ...baseline, root: join(root, 'baseline') },
    candidate: { ...candidate, root: join(root, 'candidate') },
    harnessHash: hash,
    cleanup
  };
}

async function readSceneBundle(directory: string): Promise<PerformanceFiles> {
  const files = await readPerformanceModules(directory);
  if (!files.some(([name]) => name === 'index.js')) throw new Error(`Missing production Scene bundle in ${directory}.`);
  return files;
}

function stageBuildFiles(side: string, bundle: PerformanceFiles, fixture: PerformanceFiles): PerformanceFile[] {
  return [
    ...bundle.map(([name, bytes]): PerformanceFile => [`${side}/${bundleDirectory}/${name}`, bytes]),
    ...fixture.map(([name, bytes]): PerformanceFile => [`${side}/${playbackDirectory}/${name}`, bytes])
  ];
}

async function readPointer(kind: 'capture' | 'reference') {
  try {
    return await snapshots.readPointer(kind);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    const command = kind === 'reference' ? 'promote <verify-run-id>' : 'capture';
    throw new Error(`Missing the saved Scene ${kind}. Run pnpm run webgpu:perf -- ${command} first.`, { cause: error });
  }
}
