// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer, SceneCubes, type Scene } from '@nvidia-elements/scene/bundle.js';
import type { Vec3 } from '@nvidia-elements/scene';

import { type BoxDistribution, boxCount } from './box-patterns.ts';
import { observeSubmissions, waitUntil } from './browser.ts';
import { createBoxSource } from './fixtures.ts';
import { createMarkerFixture, type MarkerProfile } from './markers.ts';
import {
  createScene,
  getFieldOffset,
  probeBatchPublication,
  readCanvas,
  type SamplingWindow,
  validateSamplingWindow
} from './scene-fixture.ts';

export { readRefreshRate } from './browser.ts';

const { stride } = SceneCubes.layout;
const positionOffset = getFieldOffset(SceneCubes.layout, 'position');
const probeX = -35;
const probeStep = 0.9;

type ProbeColors = Vec3[];
type PublicationLayer = SceneCubes | ReturnType<typeof createMarkerFixture>['layer'];

interface ScatteredFixture {
  scene: Scene;
  generation: number;
  publish(generation: number): void;
  captureOutput?: () => Promise<ProbeColors>;
  checkOutput(generation: number, output: ProbeColors | undefined): Promise<void>;
  output?: ProbeColors;
}

export interface ScatteredEdit {
  index: number;
  publishMs: number;
  editMs: number;
  submittedMs: number | null;
}

interface CubeProbe {
  index: number;
  featureId: number;
  centerY: number;
}

let fixture: ScatteredFixture | undefined;
let supportsCubeBatch: boolean | undefined;

function getFixture(): ScatteredFixture {
  if (!fixture) throw new Error('Prepare the scattered workload before sampling.');
  return fixture;
}

export function teardown(): void {
  fixture?.scene.remove();
  fixture = undefined;
}

export async function prepare(indices: number[], distribution: BoxDistribution, marker?: MarkerProfile) {
  const first = indices[0];
  const last = indices.at(-1);
  if (
    first === undefined ||
    last === undefined ||
    indices.some(index => !Number.isInteger(index) || index < 0 || index >= boxCount)
  ) {
    throw new RangeError('Scattered edits require valid marker indices.');
  }
  if (!['contiguous', 'evenly spaced', 'random'].includes(distribution)) {
    throw new Error(`Unknown marker distribution ${distribution}.`);
  }
  teardown();
  const profile = marker ? createMarkerFixture(indices, marker) : prepareCubes(indices, [first, last]);
  const { layer, captureOutput } = profile;
  const scene = createScene(profile.label);
  const camera = document.createElement('nve-scene-camera');
  const publisher = createPublisher(layer, indices, { first, distribution, supportsBatch: profile.supportsBatch });
  camera.projection = 'orthographic';
  camera.frustumHeight = 72;
  scene.append(camera, layer);
  document.body.append(scene);
  try {
    await scene.ready;
    readCanvas(scene);
    fixture = {
      scene,
      generation: 0,
      publish(generation) {
        profile.edit(generation);
        publisher.publish();
      },
      captureOutput: captureOutput && (() => captureOutput(scene)),
      checkOutput: (generation, output) => profile.checkOutput(scene, generation, output)
    };
    return { mode: publisher.mode, supportsBatch: profile.supportsBatch, stride: profile.stride };
  } catch (error) {
    scene.remove();
    throw error;
  }
}

function prepareCubes(indices: number[], probeIndices: [number, number]) {
  if (supportsCubeBatch === undefined) {
    const probe = document.createElement('nve-scene-cubes');
    probe.source = new CubeBuffer({ records: [{ position: [0, 0, 0], size: [1, 1, 1], color: '#fff' }] });
    supportsCubeBatch = probeBatchPublication(probe);
  }
  const layer = document.createElement('nve-scene-cubes');
  const source = createBoxSource();
  const probes = probeIndices.map((index, position) => ({
    index,
    featureId: 10_001 + position,
    centerY: -18 - position * 8
  }));
  for (const { index, featureId, centerY } of probes) {
    source.set(index, { featureId, position: [probeX, centerY, 12], size: [0.5, 0.5, 0.5], color: '#95e64a' });
  }
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const edits = indices.map(index => {
    const isProbe = probes.some(probe => probe.index === index);
    const offset = index * stride + positionOffset + (isProbe ? 0 : 8);
    return { offset, initial: view.getFloat32(offset, true), step: isProbe ? probeStep : 0.02 };
  });
  layer.source = source;
  return {
    label: 'Scene scattered cube updates',
    layer,
    stride,
    supportsBatch: supportsCubeBatch,
    captureOutput: undefined,
    edit(generation: number) {
      for (const { offset, initial, step } of edits) view.setFloat32(offset, initial + step * generation, true);
    },
    checkOutput: (scene: Scene, generation: number) => checkCubes(scene, layer, { generation, probes })
  };
}

function createPublisher(
  layer: PublicationLayer,
  indices: number[],
  { first, distribution, supportsBatch }: { first: number; distribution: BoxDistribution; supportsBatch: boolean }
) {
  const ranges = indices.map(start => ({ start, count: 1 }));
  const batch = { ranges };
  const contiguous = { start: first, count: indices.length };
  const modes = {
    'single range': () => layer.publish(contiguous),
    'individual ranges': () => {
      for (const range of ranges) layer.publish(range);
    },
    'batched ranges': () => layer.publish(batch)
  };
  const mode = distribution === 'contiguous' ? 'single range' : supportsBatch ? 'batched ranges' : 'individual ranges';
  return { mode, publish: modes[mode] };
}

export async function sample(options: SamplingWindow & { verifyOutput?: boolean }) {
  validateSamplingWindow(options);
  const { rate, scheduled, refreshHz, verifyOutput = false } = options;
  const current = getFixture();
  const period = 1000 / rate;
  const origin = (await new Promise<number>(requestAnimationFrame)) + 250 / refreshHz;
  const edits: ScatteredEdit[] = [];
  const controller = new AbortController();
  let finish: ((output?: ProbeColors | Promise<ProbeColors>) => void) | undefined;
  const submitted = new Promise<ProbeColors | undefined>(resolve => {
    finish = resolve;
  });
  let timer: number | undefined;
  let pending: ScatteredEdit | undefined;
  observeSubmissions(
    current.scene,
    () => {
      if (!pending) return;
      pending.submittedMs = performance.now() - origin;
      if (pending.index === scheduled - 1) finish?.(verifyOutput ? current.captureOutput?.() : undefined);
      pending = undefined;
    },
    { signal: controller.signal }
  );
  try {
    for (let index = 0; index < scheduled; index += 1) {
      const release = origin + index * period;
      while (performance.now() < release) await waitUntil(release);
      const now = performance.now();
      index = Math.min(scheduled - 1, Math.max(index, Math.floor((now - origin) / period)));
      const edit: ScatteredEdit = { index, publishMs: now - origin, editMs: 0, submittedMs: null };
      pending = edit;
      edits.push(edit);
      const started = performance.now();
      current.publish(++current.generation);
      edit.editMs = performance.now() - started;
    }
    timer = window.setTimeout(() => finish?.(), 500);
    current.output = await submitted;
    return { rate, scheduled, edits };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export function checkOutput(): Promise<void> {
  const current = getFixture();
  if (!current.generation) throw new Error('Publish scattered edits before checking output.');
  return current.checkOutput(current.generation, current.output);
}

async function checkCubes(
  scene: Scene,
  layer: SceneCubes,
  { generation, probes }: { generation: number; probes: CubeProbe[] }
): Promise<void> {
  for (const { index, featureId, centerY } of probes) {
    const centerX = probeX + generation * probeStep;
    const hit = await pickAt(centerX, centerY);
    if (
      hit?.layer !== layer ||
      hit.featureId !== featureId ||
      hit.target.kind !== 'instance' ||
      hit.target.index !== index
    ) {
      throw new Error(`Expected the submitted cube at index ${index}.`);
    }
    if (await pickAt(centerX - probeStep, centerY))
      throw new Error(`Scene still draws the previous cube at index ${index}.`);
  }

  function pickAt(worldX: number, worldY: number) {
    const point = scene.getClientPoint([worldX, worldY, 12]);
    if (point?.visibility !== 'visible') throw new Error('A cube probe is outside the submitted view.');
    return scene.pick(point.clientX, point.clientY);
  }
}
