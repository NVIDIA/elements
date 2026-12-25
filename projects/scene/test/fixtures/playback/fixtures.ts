// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer, PointBuffer, SceneCubes } from '@nvidia-elements/scene/bundle.js';
import type { Vec3 } from '@nvidia-elements/scene';

import { boxCount, seededRandom } from './box-patterns.ts';
import { getFieldOffset } from './scene-fixture.ts';

export { boxCount } from './box-patterns.ts';
export const changedBoxes = 100;
export const boxProbeFeature = 174;
export const pickProbe: Vec3 = [0, 0, 7];
export const pickFeature = 173;
export const cloudProbeCount = 32 * 32;
type ProbeTarget = 0 | 1;

export const targetProbes: readonly [
  { point: Vec3; box: Vec3; pointRGB: Vec3 },
  { point: Vec3; box: Vec3; pointRGB: Vec3 }
] = [
  { point: [-57, -15, 12], box: [-57, 20, 11], pointRGB: [38, 227, 250] },
  { point: [57, -15, 12], box: [57, 20, 11], pointRGB: [241, 92, 184] }
];

export function probeTarget(generation: number): ProbeTarget {
  return generation % 2 === 0 ? 0 : 1;
}

export function createClouds(counts: readonly number[], checkTail: boolean) {
  return counts.map((count, frame) => {
    const target = probeTarget(frame);
    const { point, pointRGB } = targetProbes[target];
    const probeStart = count - cloudProbeCount - Number(checkTail);
    const positions = new Float32Array(count * 3);
    const colors = new Uint8Array(count * 4);
    const random = seededRandom(0x1a2b3c4d ^ target);
    for (let index = 0; index < probeStart; index += 1) {
      positions[index * 3] = (random() - 0.5) * 98;
      positions[index * 3 + 1] = (random() - 0.5) * 32 - 9;
      positions[index * 3 + 2] = 17 + random() * 15;
      colors[index * 4] = 40 + random() * 42;
      colors[index * 4 + 1] = 83 + random() * 86;
      colors[index * 4 + 2] = 110 + random() * 120;
      colors[index * 4 + 3] = 255;
    }
    for (let row = 0; row < cloudProbeCount; row += 1) {
      const index = probeStart + row;
      positions.set(
        [point[0] + ((row % 32) - 15.5) * 0.06, point[1] + (Math.floor(row / 32) - 15.5) * 0.06, point[2]],
        index * 3
      );
      colors.set([...pointRGB, 255], index * 4);
    }
    // Keep the last point independently pickable so a stale draw count reveals the old tail.
    const tail: Vec3 | undefined = checkTail ? [point[0], -27 + frame, point[2]] : undefined;
    if (tail) {
      positions.set(tail, (count - 1) * 3);
      colors.set([...pointRGB, 255], (count - 1) * 4);
    }
    return { count, colors, positions, probeStart, tail, target };
  });
}

export function createPointSource(count: number): PointBuffer {
  const source = new PointBuffer({ capacity: count });
  source.setCount(count);
  return source;
}

export function createBoxSource(): CubeBuffer {
  const source = new CubeBuffer({ capacity: boxCount });
  const random = seededRandom(0x5e6f7788);
  for (let index = 0; index < boxCount; index += 1) {
    source.set(index, {
      position: [((index % 125) - 62) * 0.82, 8 + Math.floor(index / 125) * 0.27, 16 + random() * 10],
      size: [0.48, 0.18, 0.5],
      color: '#be8e64'
    });
  }
  source.set(0, { position: targetProbes[0].box, size: [2.5, 2.5, 2.5], color: '#ffa644', featureId: boxProbeFeature });
  source.set(boxCount - 1, { position: pickProbe, size: [4, 4, 4], color: '#95e64a', featureId: pickFeature });
  return source;
}

export function createBoxPublisher(layer: SceneCubes, source: CubeBuffer) {
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { stride } = SceneCubes.layout;
  const position = getFieldOffset(SceneCubes.layout, 'position');
  const range = { start: 0, count: changedBoxes };
  return (generation: number, target = probeTarget(generation)) => {
    view.setFloat32(position, targetProbes[target].box[0], true);
    for (let index = 1; index < changedBoxes; index += 1) {
      const phase = (generation + index * 7) % 60;
      view.setFloat32(index * stride + position + 4, 8 + phase * 0.02, true);
    }
    layer.publish(range);
  };
}
