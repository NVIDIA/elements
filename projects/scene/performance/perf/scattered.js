// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer, SceneCubes } from '../../dist/bundles/index.js';
import { readRefreshRate, submissionEvent, waitUntil } from './browser.js';
import { createBoxSource } from './fixtures.js';
import { createMarkerFixture } from './markers.js';

const { fields, stride } = SceneCubes.layout;
const probeX = -35;
const probeStep = 0.9;
let fixture;
let supportsBatch;
const supportsMarkerBatch = new Map();

globalThis.__webgpuTestWorkload = { ready: Promise.resolve(), prepare, sample, checkOutput, readRefreshRate };

function probeBatchPublication(layer, source) {
  layer.source = source;
  try {
    layer.publish({ ranges: [{ start: -1, count: 1 }] });
  } catch (error) {
    if (error instanceof RangeError) return true;
    throw error;
  }
  return false;
}

async function prepare(indices, distribution, marker) {
  fixture?.scene.remove();
  const layer = document.createElement(marker?.tag ?? 'nve-scene-cubes');
  const profile = marker ? prepareMarker(layer, indices, marker.edit) : prepareCubes(indices);
  const scene = document.createElement('nve-scene');
  const camera = document.createElement('nve-scene-camera');
  const publisher = createPublisher(layer, indices, distribution, profile.supportsBatch);
  camera.projection = 'orthographic';
  camera.frustumHeight = 72;
  layer.source = profile.source;
  scene.addEventListener('nve-scene-error', ({ detail }) => console.error(`[${detail.code}] ${detail.message}`));
  scene.setAttribute('aria-label', profile.label);
  scene.append(camera, layer);
  document.body.append(scene);
  await scene.ready;
  const canvas = scene.shadowRoot.querySelector('canvas');
  if (canvas.width !== 1280 || canvas.height !== 720 || devicePixelRatio !== 1) {
    throw new Error('Marker updates require 1280 × 720 at DPR 1.');
  }
  fixture = {
    scene,
    generation: 0,
    publish(generation) {
      profile.edit(generation);
      publisher.publish();
    },
    captureOutput: profile.captureOutput && (() => profile.captureOutput(scene)),
    checkOutput: (generation, output) => profile.checkOutput(scene, layer, generation, output)
  };
  return { mode: publisher.mode, supportsBatch: profile.supportsBatch, stride: layer.constructor.layout.stride };
}

function prepareMarker(layer, indices, edit) {
  const profile = createMarkerFixture(layer, indices, edit);
  if (!supportsMarkerBatch.has(layer.localName)) {
    const sample = document.createElement(layer.localName);
    supportsMarkerBatch.set(layer.localName, probeBatchPublication(sample, profile.source));
  }
  return { ...profile, supportsBatch: supportsMarkerBatch.get(layer.localName) };
}

function prepareCubes(indices) {
  supportsBatch ??= probeBatchPublication(
    document.createElement('nve-scene-cubes'),
    new CubeBuffer({ records: [{ position: [0, 0, 0], size: [1, 1, 1], color: '#fff' }] })
  );
  const source = createBoxSource();
  const probes = [indices[0], indices.at(-1)].map((index, position) => ({
    index,
    featureId: 10_001 + position,
    y: -18 - position * 8
  }));
  for (const { index, featureId, y } of probes) {
    source.set(index, { featureId, position: [probeX, y, 12], size: [0.5, 0.5, 0.5], color: '#95e64a' });
  }
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const edits = indices.map(index => {
    const isProbe = probes.some(probe => probe.index === index);
    const offset = index * stride + fields.position.offset + (isProbe ? 0 : 8);
    return { offset, initial: view.getFloat32(offset, true), step: isProbe ? probeStep : 0.02 };
  });
  return {
    label: 'Scene scattered cube updates',
    source,
    supportsBatch,
    edit(generation) {
      for (const { offset, initial, step } of edits) view.setFloat32(offset, initial + step * generation, true);
    },
    checkOutput: (scene, layer, generation) => checkCubes(scene, layer, generation, probes)
  };
}

function createPublisher(layer, indices, distribution, supportsBatch) {
  const ranges = indices.map(start => ({ start, count: 1 }));
  const batch = { ranges };
  const contiguous = { start: indices[0], count: indices.length };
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

async function sample({ rate, scheduled, refreshHz, verifyOutput = false }) {
  const period = 1000 / rate;
  const origin = (await new Promise(requestAnimationFrame)) + 250 / refreshHz;
  const edits = [];
  const controller = new AbortController();
  let finish;
  const submitted = new Promise(resolve => {
    finish = resolve;
  });
  let timer;
  let pending;
  fixture.scene.addEventListener(
    submissionEvent,
    () => {
      if (!pending) return;
      pending.submittedMs = performance.now() - origin;
      if (pending.index === scheduled - 1) finish(verifyOutput ? fixture.captureOutput?.() : undefined);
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
      const edit = { index, publishMs: now - origin, editMs: 0, submittedMs: null };
      pending = edit;
      edits.push(edit);
      const started = performance.now();
      fixture.publish(++fixture.generation);
      edit.editMs = performance.now() - started;
    }
    timer = setTimeout(finish, 500);
    fixture.output = await submitted;
    return { rate, scheduled, edits };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function checkOutput() {
  return fixture.checkOutput(fixture.generation, fixture.output);
}

async function checkCubes(scene, layer, generation, probes) {
  for (const { index, featureId, y } of probes) {
    const x = probeX + generation * probeStep;
    const hit = await pickAt(x, y);
    if (
      hit?.layer !== layer ||
      hit.featureId !== featureId ||
      hit.target.kind !== 'instance' ||
      hit.target.index !== index
    ) {
      throw new Error(`Expected the submitted cube at index ${index}.`);
    }
    if (await pickAt(x - probeStep, y)) throw new Error(`Scene still draws the previous cube at index ${index}.`);
  }

  function pickAt(x, y) {
    const point = scene.getClientPoint([x, y, 12]);
    if (point?.visibility !== 'visible') throw new Error('A cube probe is outside the submitted view.');
    return scene.pick(point.clientX, point.clientY);
  }
}
