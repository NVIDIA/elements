// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer } from '@nvidia-elements/scene/cubes';
import { LabelBuffer, type LabelInit } from '@nvidia-elements/scene/labels';
import { LineVertexBuffer } from '@nvidia-elements/scene/lines';
import { PointBuffer, ScenePoints } from '@nvidia-elements/scene/points';
import { TriangleVertexBuffer } from '@nvidia-elements/scene/triangles';
import type { SceneShading } from '@nvidia-elements/scene';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/frame/define.js';
import '@nvidia-elements/scene/heightfield/define.js';
import '@nvidia-elements/scene/labels/define.js';
import '@nvidia-elements/scene/lines/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/points/define.js';
import '@nvidia-elements/scene/polygon/define.js';
import '@nvidia-elements/scene/scene/define.js';
import '@nvidia-elements/scene/triangles/define.js';

import { installProbeLayout } from './probe-layout.js';

installProbeLayout();
const kind = new URLSearchParams(location.search).get('profile') ?? 'mesh';
const scene = document.createElement('nve-scene');
const camera = document.createElement('nve-scene-camera');
camera.behavior = 'orbit';
camera.target = [0, 0, 0];
camera.distance = 7;
camera.polarAngle = 0.9;
camera.azimuth = -0.65;
camera.near = 0.1;
camera.far = 100;
const frame = document.createElement('nve-scene-frame');
scene.append(camera, frame);
document.body.append(scene);
type CoverageLayer = HTMLElementTagNameMap[
  | 'nve-scene-body'
  | 'nve-scene-cubes'
  | 'nve-scene-heightfield'
  | 'nve-scene-labels'
  | 'nve-scene-lines'
  | 'nve-scene-mesh'
  | 'nve-scene-points'
  | 'nve-scene-polygon'
  | 'nve-scene-triangles'];

type PointAppearance = Partial<
  Pick<ScenePoints, 'size' | 'sizeUnit' | 'minSize' | 'maxSize' | 'shape' | 'softness'>
> & {
  sizes?: readonly number[] | null;
};

const corners = [
  [-10, -10, 0],
  [10, -10, 0],
  [10, 10, 0],
  [-10, 10, 0]
] as const;

function createLayer(alpha: number): CoverageLayer {
  if (kind === 'mesh') {
    const layer = document.createElement('nve-scene-mesh');
    layer.geometry = {
      positions: Float32Array.from(corners.flat()),
      normals: Float32Array.from(corners.flatMap(() => [0, 0, 1])),
      colors: Float32Array.from(corners.flatMap(() => [1, 1, 1, alpha])),
      indices: Uint32Array.from([0, 1, 2, 0, 2, 3])
    };
    return layer;
  }
  if (kind === 'body') {
    const layer = document.createElement('nve-scene-body');
    layer.geometry = [{ type: 'cube', scale: [8, 8, 1], color: `rgba(255,255,255,${alpha})` }];
    return layer;
  }
  if (kind === 'heightfield') {
    const layer = document.createElement('nve-scene-heightfield');
    layer.color = 'white';
    layer.grid = { origin: [-10, -10], spacing: 20, columns: 2, rows: 2, heights: new Float32Array(4) };
    return layer;
  }
  if (kind === 'polygon') {
    const layer = document.createElement('nve-scene-polygon');
    layer.color = 'white';
    layer.geometry = { outer: corners.map(([column, row]) => [column, row]) };
    return layer;
  }
  return kind === 'cube' || kind === 'compact' ? createCubes(alpha) : createStreamingLayer(alpha);
}

function createCubes(alpha: number) {
  const layer = document.createElement('nve-scene-cubes');
  const count = kind === 'compact' ? 25_000 : 1;
  const cubes = new CubeBuffer({ capacity: count });
  cubes.add({ size: [8, 8, 1], color: [1, 1, 1, alpha] });
  // A partially visible batch exercises the indirect draw path with the same center pixels.
  for (let index = 1; index < count; index += 1) cubes.add({ position: [200, 0, 0] });
  layer.source = cubes;
  return layer;
}

function createStreamingLayer(alpha: number) {
  let layer;
  if (kind === 'points') {
    layer = document.createElement('nve-scene-points');
    layer.size = 128;
    layer.sizeUnit = 'pixel';
    layer.source = new PointBuffer({ records: [{ position: [0, 0, 0], color: [1, 1, 1, alpha] }] });
  } else if (kind === 'lines') {
    layer = document.createElement('nve-scene-lines');
    layer.widthUnit = 'pixel';
    layer.source = new LineVertexBuffer({
      records: [-2, 2].map(column => ({ position: [column, 0, 0], width: 128, color: [1, 1, 1, alpha] }))
    });
  } else if (kind === 'labels' || kind === 'currentColor') {
    layer = document.createElement('nve-scene-labels');
    layer.style.color = 'white';
    const labels = new LabelBuffer({ capacity: 1 });
    const record: LabelInit = {
      position: [0, 0, 0],
      text: 'H',
      scale: 64,
      ...(kind === 'labels' && { color: 'white' })
    };
    labels.add(record);
    layer.source = labels;
  } else if (kind === 'triangles') {
    layer = document.createElement('nve-scene-triangles');
    layer.source = new TriangleVertexBuffer({
      records: ([0, 1, 2, 0, 2, 3] as const).map(index => ({
        position: corners[index],
        color: [1, 1, 1, alpha]
      }))
    });
  } else throw new Error(`Unknown alpha coverage profile: ${kind}`);
  return layer;
}

let layer = createLayer(1);
frame.append(layer);

export default {
  ready: scene.renderComplete,
  getProfile: () => ({ kind }),
  pause() {},
  async triggerUpdate(alpha = 0.5) {
    layer.remove();
    layer = createLayer(alpha);
    frame.append(layer);
    await scene.renderComplete;
  },
  async fade(parent: number, local: number) {
    frame.opacity = parent;
    layer.opacity = local;
    await scene.renderComplete;
  },
  async shade(mode: SceneShading) {
    if (!('shading' in layer)) throw new Error(`Shading is unavailable for the ${kind} profile.`);
    layer.shading = mode;
    await scene.renderComplete;
  },
  async stylePoints({ sizes, ...appearance }: PointAppearance) {
    if (!(layer instanceof ScenePoints)) throw new Error('Expected the points profile.');
    Object.assign(layer, appearance);
    if (sizes !== undefined) layer.sizes = sizes === null ? null : new Float32Array(sizes);
    await scene.renderComplete;
  },
  async planarPoints() {
    if (!(layer instanceof ScenePoints)) throw new Error('Expected the points profile.');
    camera.behavior = 'top';
    camera.altitude = 4;
    camera.frustumHeight = 4;
    layer.source = new PointBuffer({ capacity: 3 }).setCount(3);
    layer.publishPlanar(new Float32Array([-1, 0, 0, 0, 0, 0, 1, 0, 0]), new Uint8Array(12).fill(255));
    await scene.renderComplete;
  },
  async pointIndex(clientX: number, clientY: number) {
    const hit = await scene.pick(clientX, clientY);
    return hit?.target.kind === 'point' ? hit.target.index : null;
  },
  async pick(clientX = 320, clientY = 240) {
    return (await scene.pick(clientX, clientY))?.layer === layer;
  },
  teardown() {
    scene.remove();
  }
};
