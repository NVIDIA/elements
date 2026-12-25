// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LINE_VERTEX, type Vec3 } from '@nvidia-elements/scene';
import {
  LineVertexBuffer,
  type LineTopology,
  type LineVertexInit,
  type SceneLines
} from '@nvidia-elements/scene/lines';
import { PointBuffer } from '@nvidia-elements/scene/points';

import { waitForAnimationFrames } from '@internals/testing/performance';
import { createCubeBuffer, createPointBuffer, createVersionedPointBuffer } from './buffers.js';
import type { SceneFixture } from './fixture.js';
import { createProbeScene, pickAtPosition, pickTarget, requireObserver } from './probe-scene.js';

export async function fanoutProbe(count = 12_345) {
  const observer = requireObserver();
  const source = createVersionedPointBuffer(count);
  observer.reset();
  const probes = [createProbeScene(source), createProbeScene(source)];
  probes.forEach(probe => document.body.append(probe.scene));
  await Promise.all(probes.map(probe => probe.scene.renderComplete));
  const snapshot = observer.snapshot();
  probes.forEach(probe => probe.scene.remove());
  await waitForAnimationFrames(4);
  return snapshot;
}

export async function featureIdentityProbe({ scene, points, profile }: SceneFixture) {
  const observer = requireObserver();
  const originalSource = points.source;
  const source = createVersionedPointBuffer(profile.pointCount);
  points.source = source;
  await points.updateComplete;
  await scene.renderComplete;
  const featureIds = new Uint32Array(profile.pointCount);
  featureIds.fill(1842);
  const capture = async (mutate: () => void) => {
    observer.reset();
    mutate();
    points.publish();
    await points.updateComplete;
    await scene.renderComplete;
    return observer.snapshot();
  };
  const baseline = await capture(() => (source.featureIds = 2710));
  const assigned = await capture(() => (source.featureIds = featureIds));
  const cleared = await capture(() => (source.featureIds = null));
  points.source = originalSource;
  await points.updateComplete;
  return { assigned, baseline, cleared };
}

export async function uniformTrafficProbe(count: number) {
  const observer = requireObserver();
  const probe = createProbeScene(createPointBuffer(count, 255, count));
  document.body.append(probe.scene);
  await probe.scene.renderComplete;
  observer.reset();
  probe.camera.azimuth += 0.25;
  await probe.camera.updateComplete;
  await probe.scene.renderComplete;
  const snapshot = observer.snapshot();
  probe.scene.remove();
  await waitForAnimationFrames(4);
  return snapshot;
}

export async function coalescedPublicationProbe() {
  const observer = requireObserver();
  const probe = createProbeScene(new PointBuffer({ capacity: 3 }).setCount(3));
  const cubes = document.createElement('nve-scene-cubes');
  const source = createCubeBuffer(3, 255);
  const marker = source.at(1);
  marker.size.set(0.75, 0.75, 0.75);
  const positions = new Float32Array(9);
  const colors = new Uint8Array(12).fill(255);
  const pointPosition: Vec3 = [-2, 0, 0];
  const markerPosition: Vec3 = [2, 0, 0];
  const publish = (index: number, boxPosition: Vec3) => {
    positions.fill(100);
    positions.set(pointPosition, index * 3);
    probe.points.publishPlanar(positions, colors);
    marker.position.set(...boxPosition);
    cubes.publish({ count: 1, start: 1 });
  };
  cubes.source = source;
  probe.points.size = 6;
  probe.camera.polarAngle = 0;
  probe.camera.azimuth = 0;
  probe.scene.append(cubes);
  publish(0, [0, 0, 0]);
  document.body.append(probe.scene);
  try {
    await probe.scene.renderComplete;
    observer.reset();
    publish(1, [1, 0, 0]);
    publish(2, markerPosition);
    await probe.scene.renderComplete;
    const snapshot = observer.snapshot();
    const markerTarget = await pickTarget(probe.scene, markerPosition);
    const pointTarget = await pickTarget(probe.scene, pointPosition);
    return { afterPicking: observer.snapshot(), markerTarget, pointTarget, snapshot };
  } finally {
    probe.scene.remove();
    await waitForAnimationFrames(4);
  }
}

export async function preparedPlanarPublicationProbe() {
  const observer = requireObserver();
  const source = new PointBuffer({ capacity: 3 }).setCount(3);
  const probe = createProbeScene(source);
  const original: Vec3 = [-2, 0, 0];
  const updated: Vec3 = [2, 0, 0];
  const retained: Vec3 = [0, 2, 0];
  const positions = new Float32Array(9).fill(100);
  const colors = new Uint8Array(12).fill(255);
  positions.set(original, 0);
  positions.set(retained, 6);
  source.featureIds = new Uint32Array([100, 200, 300]);
  probe.points.size = 6;
  probe.camera.polarAngle = 0;
  probe.camera.azimuth = 0;
  probe.points.publishPlanar(positions, colors);
  document.body.append(probe.scene);
  try {
    await probe.scene.renderComplete;
    observer.reset();
    positions.fill(100);
    positions.set(updated, 3);
    source.setCount(2);
    const prefixPositions = positions.subarray(0, 6);
    const prefixColors = colors.subarray(0, 8);
    const sharedPositions = new Float32Array(new SharedArrayBuffer(prefixPositions.byteLength));
    const sharedColors = new Uint8Array(new SharedArrayBuffer(prefixColors.byteLength)).fill(255);
    if (probe.points.preparePlanar(sharedPositions, prefixColors) !== undefined) {
      throw new Error('Preparation accepted a shared point position plane.');
    }
    if (probe.points.preparePlanar(prefixPositions, sharedColors) !== undefined) {
      throw new Error('Preparation accepted a shared point color plane.');
    }
    const preparation = probe.points.preparePlanar(prefixPositions, prefixColors);
    if (!preparation) throw new Error('The prepared active point prefix was unavailable.');
    positions.fill(100);
    colors.fill(0);
    // Observe five callbacks to catch an accidental submission before release.
    await waitForAnimationFrames(5);
    const prepared = observer.snapshot();
    const originalTarget = await pickTarget(probe.scene, original);
    const pendingTarget = await pickTarget(probe.scene, updated);
    const pendingTail = await pickTarget(probe.scene, retained);
    observer.reset();
    if (!preparation.publish()) throw new Error('The prepared point publication was rejected.');
    await probe.scene.renderComplete;
    const published = observer.snapshot();
    const staleTarget = await pickTarget(probe.scene, original);
    const updatedTarget = await pickTarget(probe.scene, updated);
    const hiddenTail = await pickTarget(probe.scene, retained);

    observer.reset();
    source.setCount(1);
    probe.points.publish({ count: 0 });
    await probe.scene.renderComplete;
    const shrink = observer.snapshot();
    const hiddenUpdate = await pickTarget(probe.scene, updated);

    source.setCount(3);
    probe.points.publish({ count: 0 });
    await probe.scene.renderComplete;
    const restored = await pickAtPosition(probe.scene, retained);
    return {
      hiddenTail,
      hiddenUpdate,
      originalTarget,
      pendingTail,
      pendingTarget,
      prepared,
      published,
      retainedFeatureId: restored?.featureId,
      retainedTarget: restored?.target,
      shrink,
      staleTarget,
      updatedTarget
    };
  } finally {
    probe.scene.remove();
    await waitForAnimationFrames(4);
  }
}

export async function linePublicationProbe(topology: LineTopology, length: number) {
  const observer = requireObserver();
  const probe = createProbeScene(new PointBuffer({ capacity: 0 }));
  const lines = document.createElement('nve-scene-lines');
  const independent = topology === 'segments';
  const capacity = length + (independent ? 2 : 1);
  const record = (column: number, row: number): LineVertexInit => ({ position: [column, row, 0], width: 3 });
  // Collapsed interior edges leave room to pick the first segment and both sides of tail edits.
  const records = Array<LineVertexInit>(length).fill(record(-3, 2));
  records[0] = record(-3, -3);
  records.splice(length - 5, 5, record(-1, 2), record(0, 2), record(1, 2), record(3, 2), record(3, 0));
  const source = new LineVertexBuffer({ capacity, records });
  lines.interactive = true;
  lines.source = source;
  lines.topology = topology;
  lines.widthUnit = 'pixel';
  probe.camera.polarAngle = 0;
  probe.camera.azimuth = 0;
  probe.scene.append(lines);
  document.body.append(probe.scene);

  const first: Vec3 = [-3, -0.5, 0];
  const initialClosure: Vec3 = [0, -1.5, 0];
  const appended: Vec3 = independent ? [2, -3, 0] : [3, -1.5, 0];
  const appendedClosure: Vec3 = [0, -3, 0];
  const shrunkClosure: Vec3 = [-1, -0.5, 0];
  const oldTail: Vec3 = [3, 1, 0];
  const restored: Vec3 = independent ? [1.5, -2, 0] : [2, -1, 0];
  const publish = async (options: Parameters<SceneLines['publish']>[0], positions: Record<string, Vec3>) => {
    observer.reset();
    lines.publish(options);
    await probe.scene.renderComplete;
    const snapshot = observer.snapshot();
    const hits: Record<string, Awaited<ReturnType<typeof pickTarget>>> = {};
    for (const [name, position] of Object.entries(positions)) {
      hits[name] = await pickTarget(probe.scene, position);
    }
    return { hits, snapshot };
  };
  try {
    await probe.scene.renderComplete;
    const initial = await pickTarget(probe.scene, initialClosure);
    source.set(length, record(3, -3));
    if (independent) source.set(length + 1, record(1, -3));
    const append = await publish(
      { count: capacity - length, start: length },
      { appended, appendedClosure, first, initialClosure, priorTailToAppend: [3, -1.5, 0] }
    );

    source.set(length - 5, record(-2, 0));
    source.set(length - 4, record(0, 0));
    const edit = await publish(
      { count: 2, start: length - 5 },
      { incoming: [-2.5, 1, 0], outgoing: [0.5, 1, 0], staleIncoming: [-2, 2, 0], staleOutgoing: [0.5, 2, 0] }
    );

    source.setCount(length - 2);
    const shrink = await publish({ count: 0 }, { appended, appendedClosure, first, oldTail, shrunkClosure });

    source.set(length - 2, record(2, 2));
    source.set(length - 1, record(2, 0));
    source.set(length, record(2, -2));
    if (independent) source.set(length + 1, record(1, -2));
    const regrow = await publish(
      { count: 0 },
      {
        appended,
        appendedClosure,
        first,
        oldTail,
        restored,
        restoredClosure: [-0.5, -2.5, 0],
        restoredTail: [2, 1, 0],
        shrunkClosure
      }
    );

    for (let index = 0; index < length; index += 1) source.set(index, record(-2, 1));
    source.set(0, record(-2, -1));
    source.set(length - 2, record(2, 1));
    source.set(length - 1, record(2, -0.5));
    source.setCount(length);
    const replace = await publish(undefined, {
      first: [-2, 0, 0],
      last: [2, 0.25, 0],
      staleFirst: first,
      staleLast: restored
    });
    return { append, edit, initial, regrow, replace, shrink, stride: LINE_VERTEX.stride };
  } finally {
    probe.scene.remove();
    await waitForAnimationFrames(4);
  }
}
