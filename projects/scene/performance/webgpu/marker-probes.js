// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { waitForAnimationFrames } from '@internals/testing/performance';
import { ArrowBuffer } from '../../dist/arrows/index.js';
import { CubeBuffer } from '../../dist/cubes/index.js';
import { MarkerBuffer } from '../../dist/index.js';
import { PointBuffer } from '../../dist/points/index.js';
import { createProbeScene, pickAtPosition, requireObserver } from './probe-scene.js';

export async function scatteredMarkerOutputProbe() {
  const observer = requireObserver();
  const probe = createProbeScene(new PointBuffer({ capacity: 0 }));
  const cubes = document.createElement('nve-scene-cubes');
  const firstPosition = [-2, 1.5, 0];
  const gapPosition = [0, -1.5, 0];
  const unpublishedPosition = [0, 1.5, 0];
  const tailPosition = [2, 1.5, 0];
  const restoredPosition = [2, -1.5, 0];
  const source = new CubeBuffer({
    records: Array.from({ length: 6 }, (_, index) => ({
      color: 'orange',
      featureId: 100 + index,
      position: index === 3 ? gapPosition : [100, 0, 0],
      size: [0.75, 0.75, 0.75]
    }))
  });
  cubes.source = source;
  probe.camera.polarAngle = 0;
  probe.camera.azimuth = 0;
  probe.scene.append(cubes);
  document.body.append(probe.scene);

  const observePublication = async options => {
    observer.reset();
    cubes.publish(options);
    await probe.scene.renderComplete;
    return observer.snapshot();
  };
  const pick = async position => {
    const hit = await pickAtPosition(probe.scene, position);
    return hit ? { featureId: hit.featureId, target: hit.target } : null;
  };

  try {
    await probe.scene.renderComplete;
    const tail = source.at(5);
    source.at(0).position.set(...firstPosition);
    source.at(3).position.set(...unpublishedPosition);
    tail.position.set(...tailPosition);
    const published = await observePublication({
      ranges: [
        { start: 5, count: 1 },
        { start: 1, count: 2 },
        { start: 2, count: 1 },
        { start: 0, count: 1 }
      ]
    });
    const first = await pick(firstPosition);
    const gap = await pick(gapPosition);
    const unpublished = await pick(unpublishedPosition);
    const last = await pick(tailPosition);

    const shrink = await observePublication({ ranges: [], activeCount: 5 });
    const hidden = await pick(tailPosition);
    tail.position.set(...restoredPosition);
    tail.featureId = 205;
    const regrow = await observePublication({ ranges: [] });
    const restored = await pick(restoredPosition);
    const stale = await pick(tailPosition);
    const idle = await observePublication({ ranges: [] });
    return { hits: { first, gap, hidden, last, restored, stale, unpublished }, idle, published, regrow, shrink };
  } finally {
    probe.scene.remove();
    await waitForAnimationFrames(4);
  }
}

export async function detectionMarkerOutputProbe(kind) {
  const observer = requireObserver();
  const probe = createProbeScene(new PointBuffer({ capacity: 0 }));
  const tag = kind === 'arrows' ? 'nve-scene-arrows' : 'nve-scene-mesh';
  const layer = document.createElement(tag);
  const sibling = document.createElement(tag);
  const frame = document.createElement('nve-scene-frame');
  frame.position = [0, 2.5, 0];
  frame.append(sibling);
  probe.camera.polarAngle = 0;
  probe.camera.azimuth = 0;
  probe.scene.append(layer, frame);

  const original = [
    [-2, 0, 0],
    [0, 0, 0],
    [2, 0, 0]
  ];
  const edited = [
    [-2, -1.5, 0],
    [0, -1.5, 0],
    [2, -1.5, 0]
  ];
  const restored = [2, -3, 0];
  const records = original.map((position, index) => ({ featureId: 100 + index, position }));
  const source =
    kind === 'arrows'
      ? new ArrowBuffer({
          records: records.map(({ featureId, position }) => ({
            featureId,
            origin: position,
            shaftDiameter: 0.65,
            vector: [0, 0, 1]
          }))
        })
      : new MarkerBuffer({ records });
  if (kind === 'mesh') {
    const geometry = {
      indices: new Uint32Array([0, 1, 2]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      positions: new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0])
    };
    layer.geometry = geometry;
    sibling.geometry = geometry;
  }
  layer.source = source;
  sibling.source = source;
  // Fork the initial captures before allocating GPU storage so edits can be measured in steady state.
  layer.publish({ start: 0, count: 1 });

  const first = source.at(0);
  const tail = source.at(2);
  const move = (record, position) => (record.origin ?? record.position).set(...position);
  const pick = async position => {
    const hit = await pickAtPosition(probe.scene, position);
    if (!hit) return null;
    if (hit.layer !== layer && hit.layer !== sibling) throw new Error('The pick hit an unexpected layer.');
    return { featureId: hit.featureId, layer: hit.layer === layer ? 'edited' : 'sibling', target: hit.target };
  };
  const publish = options => observeDetectionDraws(probe.scene, observer, () => layer.publish(options));

  document.body.append(probe.scene);
  try {
    await probe.scene.renderComplete;
    move(first, edited[0]);
    first.color = [1, 0, 0, 0.5];
    first.featureId = 200;
    move(source.at(1), edited[1]);
    move(tail, edited[2]);
    const published = await publish({
      ranges: [
        { start: 2, count: 1 },
        { start: 0, count: 1 }
      ]
    });
    const publishedHits = {
      first: await pick(edited[0]),
      oldFirst: await pick(original[0]),
      gap: await pick(original[1]),
      unpublishedGap: await pick(edited[1]),
      tail: await pick(edited[2]),
      siblingFirst: await pick([-2, 2.5, 0]),
      unpublishedSibling: await pick([-2, 1, 0])
    };

    const shrink = await publish({ activeCount: 1, ranges: [] });
    const shrinkHits = { first: await pick(edited[0]), tail: await pick(edited[2]) };
    move(tail, restored);
    tail.featureId = 202;
    const regrow = await publish({ ranges: [] });
    const regrowHits = {
      gap: await pick(edited[1]),
      tail: await pick(restored),
      staleTail: await pick(edited[2]),
      siblingTail: await pick([2, 2.5, 0])
    };
    return { hits: { published: publishedHits, regrow: regrowHits, shrink: shrinkHits }, published, regrow, shrink };
  } finally {
    probe.scene.remove();
    await waitForAnimationFrames(4);
  }
}

// The shared observer records draw methods. Capture the indexed instance count in each color pass here.
async function observeDetectionDraws(targetScene, observer, operation) {
  const encoder = GPUCommandEncoder.prototype;
  const beginRenderPass = encoder.beginRenderPass;
  const instancesByPass = [];
  encoder.beginRenderPass = function (...args) {
    const pass = beginRenderPass.apply(this, args);
    const drawIndexed = pass.drawIndexed;
    const instances = [];
    instancesByPass.push(instances);
    pass.drawIndexed = function (...drawArgs) {
      instances.push(drawArgs[1] ?? 1);
      return drawIndexed.apply(this, drawArgs);
    };
    return pass;
  };
  try {
    observer.reset();
    operation();
    await targetScene.renderComplete;
    return {
      instancesByPass: instancesByPass.map(counts => counts.sort((left, right) => left - right)),
      snapshot: observer.snapshot()
    };
  } finally {
    encoder.beginRenderPass = beginRenderPass;
  }
}
