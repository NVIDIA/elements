// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { HeightfieldGrid } from '@nvidia-elements/scene/heightfield';

// Select the production CPU fallback before the scene requests its device.
if (new URL(location.href).searchParams.get('profile') === 'cpu') {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- The wrapper calls the original with the active adapter.
  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    const device = await requestDevice.call(this, ...args);
    Object.defineProperty(device, 'createComputePipeline', { value: undefined });
    return device;
  };
}

document.body.style.cssText = 'margin: 0; background: black';
const scene = document.createElement('nve-scene');
scene.setAttribute('aria-label', 'Survey grid');
scene.style.cssText = 'width: 512px; height: 512px; background: black';
const camera = document.createElement('nve-scene-camera');
camera.setAttribute('behavior', 'top');
camera.setAttribute('target', '[0,0,0]');
camera.setAttribute('altitude', '12');
camera.setAttribute('frustum-height', '8');
const terrain = document.createElement('nve-scene-heightfield');
terrain.setAttribute('color', 'white');
scene.append(camera, terrain);
document.body.append(scene);

const side = 131;
const heights = new Float32Array(side * side);
const colors = new Uint8Array(heights.length * 4).fill(255);
const grid: HeightfieldGrid = { origin: [-4, -4], columns: side, rows: side, spacing: 8 / (side - 1), heights, colors };
async function initialize() {
  await import('@nvidia-elements/scene/camera/define.js');
  await import('@nvidia-elements/scene/heightfield/define.js');
  terrain.grid = grid;
  await scene.renderComplete;
}

export default {
  ready: initialize(),
  async patch() {
    for (const column of [63, 65]) {
      for (let row = 63; row < 67; row++) {
        const start = row * side + column;
        heights.fill(0.5, start, start + 2);
        colors.set([118, 185, 0, 255, 118, 185, 0, 255], start * 4);
      }
      terrain.publish({ column, row: 63, width: 2, height: 4 });
    }
    scene.getBounds({ content: [terrain] });
    await scene.renderComplete;
  },
  async replace() {
    terrain.grid = grid;
    await scene.renderComplete;
  },
  async publish() {
    heights.fill(0);
    colors.fill(255);
    terrain.publish();
    await scene.renderComplete;
  },
  async pick() {
    const hit = await scene.pick(256, 256);
    return hit?.layer === terrain ? hit.worldPosition[2] : null;
  },
  teardown() {
    scene.remove();
  }
};
