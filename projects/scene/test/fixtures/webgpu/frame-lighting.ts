// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { compileShapes, MarkerBuffer, quaternionFromRpy } from '@nvidia-elements/scene';
import { CubeBuffer } from '@nvidia-elements/scene/cubes';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/frame/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/scene/define.js';

import { installProbeLayout } from './probe-layout.js';

installProbeLayout();
const kind = new URLSearchParams(location.search).get('profile') ?? 'marker';
const scene = document.createElement('nve-scene');
const camera = document.createElement('nve-scene-camera');
camera.behavior = 'orbit';
camera.target = [1_000_000, -2_000_000, 0];
camera.distance = 6;
camera.polarAngle = 0.9;
camera.azimuth = -0.65;
camera.near = 0.1;
camera.far = 100;
const frame = document.createElement('nve-scene-frame');
frame.position = [...camera.target];
const layer = document.createElement(kind === 'mesh' ? 'nve-scene-mesh' : 'nve-scene-cubes');
if ('geometry' in layer) layer.geometry = compileShapes([{ type: 'cube' }]);
const source =
  kind === 'mesh'
    ? new MarkerBuffer({ records: [{ scale: [1.8, 0.9, 1.4], featureId: 42 }] })
    : new CubeBuffer({ records: [{ size: [1.8, 0.9, 1.4], featureId: 42 }] });
layer.source = source;
frame.append(layer);
scene.append(camera, frame);
document.body.append(scene);

async function setPose(mode: 'frame' | 'instance' | 'split') {
  const angle = Math.PI / 3;
  frame.orientation = quaternionFromRpy([mode === 'frame' ? angle : mode === 'split' ? angle / 2 : 0, 0, 0]);
  source
    .at(0)
    .orientation.set(...quaternionFromRpy([mode === 'instance' ? angle : mode === 'split' ? angle / 2 : 0, 0, 0]));
  layer.publish();
  await scene.renderComplete;
}

const ready = setPose('frame');
export default {
  ready,
  getProfile: () => ({ kind }),
  pause() {},
  triggerUpdate: setPose,
  async pick() {
    const hit = await scene.pick(320, 240);
    return hit && { featureId: hit.featureId, kind: hit.target.kind };
  },
  teardown() {
    scene.remove();
  }
};
