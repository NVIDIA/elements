// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LabelBuffer } from '@nvidia-elements/scene/bundle.js';
import type { Vec3 } from '@nvidia-elements/scene';
import type { Scene } from '@nvidia-elements/scene/scene';

import { observeSubmissions, waitUntil } from './browser.ts';
import { associateTextFrames, classifyText, type TextEdit } from './label-text.ts';
import { createScene, readCanvas, validateSamplingWindow, type SamplingWindow } from './scene-fixture.ts';

export { readRefreshRate } from './browser.ts';

const labelCount = 10_000;
const probe: Vec3 = [0, 0, 20];
const crop = { width: 260, height: 48 };
interface LabelFixture {
  scene: Scene;
  identifyText: (mask: Uint8Array) => number;
  read: () => Promise<Uint8Array>;
  finalPixels?: Uint8ClampedArray;
  reference(): Scene;
  textCount: number;
  textIndex: number;
  publish(textIndex: number): void;
}

let fixture: LabelFixture | undefined;

function getFixture(): LabelFixture {
  if (!fixture) throw new Error('Prepare the label workload before sampling.');
  return fixture;
}

export function teardown(): void {
  fixture?.scene.remove();
  fixture = undefined;
}

function createLabelScene(count: number, text: string, batch?: { changes: number; text: string }) {
  const scene = createScene('Scene label update performance');
  const camera = document.createElement('nve-scene-camera');
  const layer = document.createElement('nve-scene-labels');
  const source = new LabelBuffer({ capacity: count });
  camera.projection = 'orthographic';
  camera.frustumHeight = 72;
  for (let index = 0; index < count; index += 1) {
    const row = Math.floor(index / 100);
    const rowY = row < 50 ? 6 + row * 0.56 : -6 - (row - 50) * 0.56;
    source.add({
      text: batch && index < batch.changes ? batch.text : text,
      position: index === 0 ? probe : [((index % 100) - 50) * 1.18, rowY, 20],
      color: '#fff',
      scale: index === 0 ? 24 : 12
    });
  }
  layer.source = source;
  scene.append(camera, layer);
  return { scene, layer, source };
}

function readProbe({ scene }: { scene: Scene }): () => Promise<Uint8Array> {
  const canvas = readCanvas(scene);
  const point = scene.getClientPoint(probe);
  if (point?.visibility !== 'visible') throw new Error('The text probe is outside the submitted view.');
  const cropX = Math.round(point.clientX) - crop.width / 2;
  const cropY = Math.round(point.clientY) - crop.height / 2;
  const context = new OffscreenCanvas(crop.width, crop.height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not read the label probe pixels.');
  return async () => {
    const bitmap = await createImageBitmap(canvas, cropX, cropY, crop.width, crop.height);
    try {
      context.clearRect(0, 0, crop.width, crop.height);
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, crop.width, crop.height);
      const mask = new Uint8Array(crop.width * crop.height);
      for (let index = 0; index < mask.length; index += 1) mask[index] = Number((data[index * 4 + 1] ?? 0) > 90);
      return mask;
    } finally {
      bitmap.close();
    }
  };
}

async function referenceTexts(texts: string[]) {
  const masks = [];
  for (const text of texts) {
    const reference = createLabelScene(1, text);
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

export async function prepare(changes: number): Promise<void> {
  if (!Number.isInteger(changes) || changes < 1 || changes > labelCount) {
    throw new RangeError(`Expected 1 to ${labelCount} changed labels.`);
  }
  teardown();
  const texts =
    changes === 1
      ? ['car 123', 'car 124']
      : Array.from({ length: 8 }, (_, index) => `car ${123 + index} ${45 + index} km/h ${87 + index}%`);
  const identifyText = await referenceTexts(texts);
  const initialText = texts[0];
  if (initialText === undefined) throw new Error('Missing initial text.');
  const current = createLabelScene(labelCount, initialText);
  document.body.append(current.scene);
  try {
    await current.scene.ready;
    const read = readProbe(current);
    if (identifyText(await read()) !== 0) throw new Error('The starting label pixels differ from the reference text.');
    const records = Array.from({ length: changes }, (_, index) => current.source.at(index));
    const range = { start: 0, count: changes };
    fixture = {
      scene: current.scene,
      identifyText,
      read,
      reference() {
        const finalText = texts[this.textIndex];
        if (!finalText) throw new Error('Missing final label text.');
        return createLabelScene(labelCount, initialText, { changes, text: finalText }).scene;
      },
      textCount: texts.length,
      textIndex: 0,
      publish(textIndex) {
        const text = texts[textIndex];
        if (text === undefined) throw new Error(`Missing label text ${textIndex}.`);
        for (const record of records) record.text = text;
        current.layer.publish(range);
        this.textIndex = textIndex;
      }
    };
  } catch (error) {
    current.scene.remove();
    throw error;
  }
}

export async function reset(): Promise<void> {
  const current = getFixture();
  if (current.textIndex !== 0)
    await captureFrames(current, final => {
      final();
      current.publish(0);
    });
}

type TextFrame = [timestamp: number, textIndex: number];
type PublishLabels = (final: () => void) => void | Promise<void>;

async function captureFrames(current: LabelFixture, publish: PublishLabels): Promise<TextFrame[]> {
  const { scene, read, identifyText } = current;
  const controller = new AbortController();
  const frames: Promise<TextFrame>[] = [];
  let timer: number | undefined;
  let finish: (() => void) | undefined;
  let awaitingLast = false;
  const finalFrame = new Promise<void>(resolve => {
    finish = resolve;
  });
  const observe = () => {
    const time = performance.now();
    const expected = current.textIndex;
    // The submission supplies the time. Only pixels from that same submission can finish the edit.
    const pixels = awaitingLast ? readPixels(scene) : undefined;
    const readFrame = Promise.all([read(), pixels]).then(([mask, submitted]): TextFrame => {
      const actual = identifyText(mask);
      if (actual < 0) throw new Error('The submitted label pixels do not match any known text.');
      if (submitted && actual === expected && expected === current.textIndex) {
        current.finalPixels = submitted;
        finish?.();
      }
      return [time, actual];
    });
    // The loop reads each frame in order after the scheduled edits.
    readFrame.catch(() => finish?.());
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
      timer = window.setTimeout(
        () => reject(new Error('The final label text did not submit within five seconds.')),
        5000
      );
    });
    await Promise.race([finalFrame, timeout]);
    return await Promise.all(frames);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function readPixels(scene: Scene) {
  const canvas = readCanvas(scene);
  const bitmap = await createImageBitmap(canvas);
  try {
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    if (!context) throw new Error('Could not read the label image.');
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  } finally {
    bitmap.close();
  }
}

export async function checkOutput() {
  const current = getFixture();
  const actual = current.finalPixels;
  if (!actual) throw new Error('Missing final label image.');
  // Rebuild the whole frame independently after timing and upload observation.
  const reference = current.reference();
  current.scene.replaceWith(reference);
  try {
    await reference.ready;
    const expected = await readPixels(reference);
    if (expected.some((value, index) => Math.abs(value - (actual[index] ?? -255)) > 2)) {
      throw new Error('The final label batch differs from the independently rendered records.');
    }
  } finally {
    reference.remove();
  }
}

export async function sample(options: SamplingWindow) {
  validateSamplingWindow(options);
  const { rate, scheduled, refreshHz } = options;
  const current = getFixture();
  delete current.finalPixels;
  const period = 1000 / rate;
  const origin = (await new Promise<number>(requestAnimationFrame)) + 250 / refreshHz;
  const initialText = current.textIndex;
  const edits: TextEdit[] = [];
  const frames = await captureFrames(current, async final => {
    for (let index = 0; index < scheduled; index += 1) {
      const deadline = origin + index * period;
      while (performance.now() < deadline) await waitUntil(deadline);
      const now = performance.now();
      index = Math.min(scheduled - 1, Math.max(index, Math.floor((now - origin) / period)));
      const last = index === scheduled - 1;
      if (last) final();
      const textIndex = nextTextIndex(current, last);
      edits.push({ index, textIndex, publishMs: now - origin, submittedMs: null });
      current.publish(textIndex);
    }
  });
  associateTextFrames(edits, frames, { origin, initialText });
  const last = edits.at(-1);
  if (!last || last.submittedMs === null) throw new Error('The last label edit never changed the rendered text.');
  return { rate, scheduled, frames: frames.length, edits };
}

function nextTextIndex({ textCount, textIndex }: LabelFixture, last: boolean): number {
  if (textCount === 2) return 1 - textIndex;
  // Reserve one version for the final batch so obsolete frames cannot end the run.
  return last ? textCount - 1 : (textIndex + 1) % (textCount - 1);
}
