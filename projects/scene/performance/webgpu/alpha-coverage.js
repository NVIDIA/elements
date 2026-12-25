// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer } from '../../dist/cubes/index.js';
import { LabelBuffer } from '../../dist/labels/index.js';
import { LineVertexBuffer } from '../../dist/lines/index.js';
import { PointBuffer } from '../../dist/points/index.js';
import { TriangleVertexBuffer } from '../../dist/triangles/index.js';
import '../../dist/body/define.js';
import '../../dist/camera/define.js';
import '../../dist/cubes/define.js';
import '../../dist/frame/define.js';
import '../../dist/heightfield/define.js';
import '../../dist/labels/define.js';
import '../../dist/lines/define.js';
import '../../dist/mesh/define.js';
import '../../dist/points/define.js';
import '../../dist/polygon/define.js';
import '../../dist/scene/define.js';
import '../../dist/triangles/define.js';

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
let layer;

const corners = [
  [-10, -10, 0],
  [10, -10, 0],
  [10, 10, 0],
  [-10, 10, 0]
];

function setAlpha(alpha) {
  layer?.remove();
  if (kind === 'mesh') {
    layer = document.createElement('nve-scene-mesh');
    layer.geometry = {
      positions: Float32Array.from(corners.flat()),
      normals: Float32Array.from(corners.flatMap(() => [0, 0, 1])),
      colors: Float32Array.from(corners.flatMap(() => [1, 1, 1, alpha])),
      indices: Uint32Array.from([0, 1, 2, 0, 2, 3])
    };
  } else if (kind === 'body') {
    layer = document.createElement('nve-scene-body');
    layer.geometry = [{ type: 'cube', scale: [8, 8, 1], color: `rgba(255,255,255,${alpha})` }];
  } else if (kind === 'heightfield') {
    layer = document.createElement('nve-scene-heightfield');
    layer.color = 'white';
    layer.grid = { origin: [-10, -10], spacing: 20, columns: 2, rows: 2, heights: new Float32Array(4) };
  } else if (kind === 'polygon') {
    layer = document.createElement('nve-scene-polygon');
    layer.color = 'white';
    layer.geometry = { outer: corners.map(([x, y]) => [x, y]) };
  } else if (kind === 'cube' || kind === 'compact') {
    layer = createCubes(alpha);
  } else {
    layer = createStreamingLayer(alpha);
  }
  frame.append(layer);
}

function createCubes(alpha) {
  const layer = document.createElement('nve-scene-cubes');
  const count = kind === 'compact' ? 25_000 : 1;
  const cubes = new CubeBuffer({ capacity: count });
  cubes.add({ size: [8, 8, 1], color: [1, 1, 1, alpha] });
  // A partially visible batch exercises the indirect draw path with the same center pixels.
  for (let i = 1; i < count; i += 1) cubes.add({ position: [200, 0, 0] });
  layer.source = cubes;
  return layer;
}

function createStreamingLayer(alpha) {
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
      records: [-2, 2].map(x => ({ position: [x, 0, 0], width: 128, color: [1, 1, 1, alpha] }))
    });
  } else if (kind === 'labels' || kind === 'currentColor') {
    layer = document.createElement('nve-scene-labels');
    layer.style.color = 'white';
    const labels = new LabelBuffer({ capacity: 1 });
    const record = { position: [0, 0, 0], text: 'H', scale: 64 };
    if (kind === 'labels') record.color = 'white';
    labels.add(record);
    layer.source = labels;
  } else if (kind === 'triangles') {
    layer = document.createElement('nve-scene-triangles');
    layer.source = new TriangleVertexBuffer({
      records: [0, 1, 2, 0, 2, 3].map(index => ({
        position: corners[index],
        color: [1, 1, 1, alpha]
      }))
    });
  } else throw new Error(`Unknown alpha coverage profile: ${kind}`);
  return layer;
}

setAlpha(1);

globalThis.__webgpuTestWorkload = {
  ready: scene.renderComplete,
  getProfile: () => ({ kind }),
  pause() {},
  async triggerUpdate(alpha = 0.5) {
    setAlpha(alpha);
    await scene.renderComplete;
  },
  async fade(parent, local) {
    frame.opacity = parent;
    layer.opacity = local;
    await scene.renderComplete;
  },
  async shade(mode) {
    layer.shading = mode;
    await scene.renderComplete;
  },
  async stylePoints({ sizes, ...appearance }) {
    Object.assign(layer, appearance);
    if (sizes !== undefined) layer.sizes = sizes === null ? null : new Float32Array(sizes);
    await scene.renderComplete;
  },
  async planarPoints() {
    camera.behavior = 'top';
    camera.altitude = 4;
    camera.frustumHeight = 4;
    layer.source = new PointBuffer({ capacity: 3 }).setCount(3);
    layer.publishPlanar(new Float32Array([-1, 0, 0, 0, 0, 0, 1, 0, 0]), new Uint8Array(12).fill(255));
    await scene.renderComplete;
  },
  async pointIndex(x, y) {
    return (await scene.pick(x, y))?.target.index ?? null;
  },
  async pick(x = 320, y = 240) {
    return (await scene.pick(x, y))?.layer === layer;
  },
  teardown() {
    scene.remove();
  }
};
