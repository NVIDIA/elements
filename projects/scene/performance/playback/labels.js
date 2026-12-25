// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LabelBuffer } from '../../dist/bundles/index.js';
import { readRefreshRate, observeSubmissions, waitUntil } from './browser.js';
import { associateTextFrames, classifyText } from './label-text.js';

const labelCount = 10_000;
const width = 1280;
const height = 720;
const probe = [0, 0, 20];
const crop = { width: 260, height: 48 };
let fixture;

globalThis.__webgpuTestWorkload = { ready: Promise.resolve(), prepare, sample, reset, readRefreshRate };

function createScene(count, text) {
  const scene = document.createElement('nve-scene');
  const camera = document.createElement('nve-scene-camera');
  const layer = document.createElement('nve-scene-labels');
  const source = new LabelBuffer({ capacity: count });
  camera.projection = 'orthographic';
  camera.frustumHeight = 72;
  scene.setAttribute('aria-label', 'Scene label update performance');
  scene.addEventListener('nve-scene-error', ({ detail }) => console.error(`[${detail.code}] ${detail.message}`));
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(index / 100);
    const y = row < 50 ? 6 + row * 0.56 : -6 - (row - 50) * 0.56;
    source.add({
      text,
      position: index === 0 ? probe : [((index % 100) - 50) * 1.18, y, 20],
      color: '#fff',
      scale: index === 0 ? 24 : 12
    });
  }
  layer.source = source;
  scene.append(camera, layer);
  return { scene, layer, source };
}

function readProbe({ scene }) {
  const canvas = scene.shadowRoot.querySelector('canvas');
  if (canvas.width !== width || canvas.height !== height || devicePixelRatio !== 1) {
    throw new Error(`Scene labels require ${width} × ${height} at DPR 1.`);
  }
  const { clientX, clientY, visibility } = scene.getClientPoint(probe);
  if (visibility !== 'visible') throw new Error('The text probe is outside the submitted view.');
  const x = Math.round(clientX) - crop.width / 2;
  const y = Math.round(clientY) - crop.height / 2;
  const context = new OffscreenCanvas(crop.width, crop.height).getContext('2d', { willReadFrequently: true });
  return async () => {
    const bitmap = await createImageBitmap(canvas, x, y, crop.width, crop.height);
    try {
      context.clearRect(0, 0, crop.width, crop.height);
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, crop.width, crop.height);
      const mask = new Uint8Array(crop.width * crop.height);
      for (let index = 0; index < mask.length; index += 1) mask[index] = Number(data[index * 4 + 1] > 90);
      return mask;
    } finally {
      bitmap.close();
    }
  };
}

async function referenceTexts(texts) {
  const masks = [];
  for (const text of texts) {
    const reference = createScene(1, text);
    document.body.append(reference.scene);
    try {
      await reference.scene.ready;
      masks.push(await readProbe(reference)());
    } finally {
      reference.scene.remove();
    }
  }
  return classifyText(masks);
}

async function prepare(changes) {
  fixture?.scene.remove();
  const texts =
    changes === 1
      ? ['car 123', 'car 124']
      : Array.from({ length: 8 }, (_, index) => `car ${123 + index} ${45 + index} km/h ${87 + index}%`);
  const identifyText = await referenceTexts(texts);
  const current = createScene(labelCount, texts[0]);
  document.body.append(current.scene);
  await current.scene.ready;
  const read = readProbe(current);
  if (identifyText(await read()) !== 0) throw new Error('The starting label pixels differ from the reference text.');
  const records = Array.from({ length: changes }, (_, index) => current.source.at(index));
  const range = { start: 0, count: changes };
  fixture = {
    scene: current.scene,
    identifyText,
    read,
    textCount: texts.length,
    textIndex: 0,
    publish(textIndex) {
      for (const record of records) record.text = texts[textIndex];
      current.layer.publish(range);
      this.textIndex = textIndex;
    }
  };
}

async function reset() {
  if (fixture.textIndex !== 0) await captureFrames(() => fixture.publish(0));
}

async function captureFrames(publish) {
  const { scene, read, identifyText } = fixture;
  const controller = new AbortController();
  const frames = [];
  let timer;
  let finish;
  let awaitingLast = false;
  const finalFrame = new Promise(resolve => {
    finish = resolve;
  });
  const observe = () => {
    const time = performance.now();
    const expected = fixture.textIndex;
    // The submission supplies the time. Only pixels from that same submission can finish the edit.
    const readFrame = read().then(mask => {
      const actual = identifyText(mask);
      if (actual < 0) throw new Error('The submitted label pixels do not match any known text.');
      if (awaitingLast && actual === expected && expected === fixture.textIndex) finish();
      return [time, actual];
    });
    // The loop reads each frame in order after the scheduled edits.
    readFrame.catch(finish);
    frames.push(readFrame);
  };
  observeSubmissions(scene, observe, { signal: controller.signal });
  try {
    await publish(() => {
      awaitingLast = true;
    });
    // A frame can resolve while the final publication's callback is unwinding.
    awaitingLast = true;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('The final label text did not submit within five seconds.')), 5000);
    });
    await Promise.race([finalFrame, timeout]);
    return await Promise.all(frames);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function sample({ rate, scheduled, refreshHz }) {
  const period = 1000 / rate;
  const origin = (await new Promise(requestAnimationFrame)) + 250 / refreshHz;
  const initialText = fixture.textIndex;
  const edits = [];
  const frames = await captureFrames(async final => {
    for (let index = 0; index < scheduled; index += 1) {
      const deadline = origin + index * period;
      while (performance.now() < deadline) await waitUntil(deadline);
      const now = performance.now();
      index = Math.min(scheduled - 1, Math.max(index, Math.floor((now - origin) / period)));
      const last = index === scheduled - 1;
      if (last) final();
      const textIndex = nextTextIndex(last);
      edits.push({ index, textIndex, publishMs: now - origin, submittedMs: null });
      fixture.publish(textIndex);
    }
  });
  associateTextFrames(edits, frames, origin, initialText);
  if (edits.at(-1).submittedMs === null) throw new Error('The last label edit never changed the rendered text.');
  return { rate, scheduled, frames: frames.length, edits };
}

function nextTextIndex(last) {
  const { textCount, textIndex } = fixture;
  if (textCount === 2) return 1 - textIndex;
  // Reserve one version for the final batch so obsolete frames cannot end the run.
  return last ? textCount - 1 : (textIndex + 1) % (textCount - 1);
}
