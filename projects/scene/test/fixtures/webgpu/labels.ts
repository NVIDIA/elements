// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LABEL } from '@nvidia-elements/scene';
import { LabelBuffer, type LabelInit, type SceneLabels } from '@nvidia-elements/scene/labels';
import type { Scene } from '@nvidia-elements/scene/scene';

import { waitForAnimationFrames } from '@internals/testing/performance';
import { fieldOffset } from './buffers.js';
import type { WorkloadObserver } from './probe-scene.js';

export const LABEL_COUNT = 10_000;
type LabelOutputScene = ReturnType<typeof createLabelOutputScene>;
let labelOutputProbe: { edited: LabelOutputScene; reference: LabelOutputScene } | undefined;
const storageBufferUsage = 0x80;
const labelPositionOffset = fieldOffset(LABEL, 'position');

export function createLabelBuffer(count: number, text?: string) {
  const source = new LabelBuffer({ capacity: count });
  for (let index = 0; index < count; index += 1) {
    const column = index % 100;
    const row = Math.floor(index / 100);
    source.add({
      color: [0.46, 0.73, 0, 0.9],
      position: [(column - 49.5) * 0.45, (row - 49.5) * 0.45, 0],
      scale: 12,
      text: text ?? `label-${String(index).padStart(6, '0')}`
    });
  }
  return source;
}

export function publishLabelPositions(labels: SceneLabels, source: LabelBuffer, height: number) {
  const bytes = source.mutableBytes;
  const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < LABEL_COUNT; index += 1) {
    records.setFloat32(index * LABEL.stride + labelPositionOffset + 8, height, true);
  }
  labels.publish({ activeCount: LABEL_COUNT, count: LABEL_COUNT, start: 0 });
}

export async function labelEditTrafficProbe(scene: Scene, labels: SceneLabels | null, observer: WorkloadObserver) {
  if (!labels) throw new Error('The label workload did not create its layer.');
  observer.reset();
  const source = createLabelBuffer(LABEL_COUNT, 'car 123');
  labels.source = source;
  await waitForLabelGlyphWrite(scene, observer, LABEL_COUNT * 216);

  const index = LABEL_COUNT / 2;
  const label = source.at(index);
  const range = { count: 1, start: index };
  observer.reset();
  label.text = 'car 124';
  labels.publish(range);
  await waitForLabelGlyphWrite(scene, observer);
  const text = observer.snapshot();

  const observe = async (edit: () => void) => {
    observer.reset();
    edit();
    await scene.renderComplete;
    return observer.snapshot();
  };
  const snapshot = await observe(() => publishLabelPositions(labels, source, 0.08));
  const position = await observe(() => {
    // eslint-disable-next-line id-length -- Change only the z coordinate through the packed record API.
    label.position.z += 0.01;
    labels.publish(range);
  });
  const color = await observe(() => {
    label.color = [1, 1, 1, 1];
    labels.publish(range);
  });

  return { color, index, position, snapshot, text };
}

async function waitForLabelGlyphWrite(scene: Scene, observer: WorkloadObserver, exactBytes?: number) {
  for (let frame = 0; frame < 60; frame += 1) {
    if (
      observer
        .snapshot()
        .writes.some(
          write =>
            (write.usage ?? 0) & storageBufferUsage &&
            (exactBytes === undefined ? write.size > LABEL.stride : write.size === exactBytes)
        )
    ) {
      // An asynchronous rebuild uploads before it requests the next color frame.
      await scene.renderComplete;
      return;
    }
    await waitForAnimationFrames(1);
  }
  throw new Error('The published label edit did not upload glyphs.');
}

export async function openLabelOutputProbe() {
  const edited = createLabelOutputScene(0, 'car 123');
  const reference = createLabelOutputScene(320, 'car 123');
  labelOutputProbe = { edited, reference };
  document.body.append(edited.scene, reference.scene);
  await Promise.all([edited.scene.renderComplete, reference.scene.renderComplete]);
}

export async function publishLabelOutputEdits(superseded: string, latest: string) {
  if (!labelOutputProbe) throw new Error('The label output probe is unavailable.');
  const { edited, reference } = labelOutputProbe;
  const label = edited.source.at(1);
  for (const text of [superseded, latest]) {
    label.text = text;
    edited.labels.publish({ count: 1, start: 1 });
    // Allow the first glyph build to start before the next edit supersedes it.
    await waitForAnimationFrames(1);
  }
  const nextReference = createLabelOutputScene(320, latest);
  labelOutputProbe.reference = nextReference;
  reference.scene.replaceWith(nextReference.scene);
  await nextReference.scene.renderComplete;
}

function createLabelOutputScene(left: number, text: string) {
  const probeScene = document.createElement('nve-scene');
  probeScene.style.cssText = `position:fixed;left:${left}px;top:0;width:320px;height:192px;background:black;z-index:1`;
  const probeCamera = document.createElement('nve-scene-camera');
  probeCamera.setAttribute('behavior', 'top');
  probeCamera.setAttribute('altitude', '6');
  probeCamera.setAttribute('frustum-height', '6');
  const labels = document.createElement('nve-scene-labels');
  const source = createLabelOutputSource(text);
  labels.source = source;
  labels.interactive = true;
  probeScene.append(probeCamera, labels);
  return { labels, scene: probeScene, source };
}

function createLabelOutputSource(text: string) {
  // Offscreen labels keep the length-changing edits on the asynchronous preparation path.
  const offscreenLabel: LabelInit = { position: [100, 100, 0], text: 'car 123' };
  const records = Array<LabelInit>(LABEL_COUNT).fill(offscreenLabel);
  records[0] = { color: 'red', featureId: 101, position: [0, -1.75, 0], scale: 40, text: 'ahead' };
  records[1] = { color: 'lime', featureId: 102, position: [0, 0, 0], scale: 40, text };
  records[2] = { color: 'blue', featureId: 103, position: [0, 1.75, 0], scale: 40, text: 'behind' };
  return new LabelBuffer({ records });
}

export async function pickLabelOutputProbe(points: readonly (readonly [number, number])[]) {
  if (!labelOutputProbe) throw new Error('The label output probe is unavailable.');
  const { edited } = labelOutputProbe;
  const hits = [];
  for (const [clientX, clientY] of points) {
    const hit = await edited.scene.pick(clientX + 0.5, clientY + 0.5);
    hits.push(hit ? { featureId: hit.featureId, target: hit.target } : null);
  }
  return hits;
}

export async function closeLabelOutputProbe() {
  labelOutputProbe?.edited.scene.remove();
  labelOutputProbe?.reference.scene.remove();
  labelOutputProbe = undefined;
  await waitForAnimationFrames(4);
}
