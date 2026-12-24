// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/button-group/define.js';
import '@nvidia-elements/scene/axes/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/points/define.js';
import '@nvidia-elements/scene/gridlines/define.js';

export default {
  title: 'Elements/Scene/Points',
  component: 'nve-scene-points'
};

/**
 * @summary A multicolor scatter plot combines deterministic 3D samples with a grid and axes. Use it to compare spatial categories at a glance.
 */
export const Default = {
  render: () => html`
    <nve-scene id="example-scene" aria-label="example points scene">
      <nve-scene-camera behavior="orbit" distance="4"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-points id="example-points" size="8"></nve-scene-points>
    </nve-scene>
    <script type="module">
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      const points = new PointBuffer({ capacity: 3 });
      points.set(0, { position: [0, 0, 0.2], color: 'cyan' });
      points.set(1, { position: [0.25, 0, 0.4], color: 'magenta' });
      points.set(2, { position: [0.5, 0, 0.6], color: 'yellow' });
      document.querySelector('#example-points').source = points;
    </script>
  `
};

/**
 * @summary A multicolor scatter plot combines deterministic 3D samples with a grid and axes. Use it to compare spatial categories at a glance.
 */
export const ScatterPlot = {
  render: () => html`
    <nve-scene id="scatter-scene" aria-label="multicolor 3D scatter plot">
      <nve-scene-camera
        behavior="orbit"
        projection="perspective"
        target="[0,0,2.2]"
        distance="18"
        polar-angle="0.86"
        azimuth="-0.88"
        vertical-field-of-view="0.785398163"></nve-scene-camera>
      <nve-scene-gridlines spacing="1" count="15" width="1"></nve-scene-gridlines>
      <nve-scene-axes length="8" width="1"></nve-scene-axes>
      <nve-scene-points id="scatter-points" size="8"></nve-scene-points>
    </nve-scene>
    <script type="module">
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/axes/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      let seed = 2026;
      const count = 36;
      const points = new PointBuffer({ capacity: count });
      const palette = [
        [0.66, 0.25, 0.96, 1],
        [1, 0.82, 0.25, 1],
        [0.28, 0.64, 1, 1],
        [0.28, 0.96, 0.54, 1],
        [1, 0.31, 0.35, 1]
      ];
      const pointLayer = document.querySelector('#scatter-points');
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

      for (let index = 0; index < count; index += 1) {
        points.set(index, {
          position: [(random() - 0.5) * 12, (random() - 0.5) * 12, 0.3 + random() * 3.7],
          color: palette[index % palette.length]
        });
      }

      pointLayer.source = points;
    </script>
  `
};

/**
 * @summary Display-stable markers contrast with spatially scaled geometry. Use this pattern when overlays and physical measurements must remain visually distinct as the camera moves.
 */
export const SizeUnits = {
  render: () => html`
    <nve-scene aria-label="Pixel and world point sizes" style="min-height: 480px">
      <nve-scene-camera behavior="orbit" projection="perspective" target="[0,0,0]" distance="8"></nve-scene-camera>
      <nve-scene-gridlines count="8"></nve-scene-gridlines>
      <nve-scene-points id="pixel-size" size="12"></nve-scene-points>
      <nve-scene-points id="world-size" size="0.4" size-unit="world"></nve-scene-points>
    </nve-scene>
    <script type="module">
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      const pixelPoints = new PointBuffer({ capacity: 1 });
      const worldPoints = new PointBuffer({ capacity: 1 });
      pixelPoints.set(0, { position: [-1.5, 0, 0.05], color: 'cyan' });
      worldPoints.set(0, { position: [1.5, 0, 0.05], color: 'magenta' });
      document.querySelector('#pixel-size').source = pixelPoints;
      document.querySelector('#world-size').source = worldPoints;
    </script>
  `
};

/**
 * @summary Mark detection centers with small circles and encode position uncertainty with larger soft circles.
 */
export const Uncertainty = {
  render: () => html`
    <nve-scene aria-label="Detection positions with uncertainty increasing from left to right">
      <nve-scene-camera behavior="orbit" projection="perspective" target="[0,0,0]" distance="8" polar-angle="0.6" azimuth="-1.570796327"></nve-scene-camera>
      <nve-scene-gridlines spacing="0.5" count="12" opacity="0.2"></nve-scene-gridlines>
      <nve-scene-points id="detection-centers" shape="circle" size="7"></nve-scene-points>
      <nve-scene-points id="detection-spread" shape="circle" softness="1" opacity="0.45" size-unit="world" min-size="16" max-size="128"></nve-scene-points>
    </nve-scene>
    <script type="module">
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      const detections = new PointBuffer({ capacity: 5 });
      const radii = [0.15, 0.24, 0.36, 0.52, 0.75];
      for (const index of radii.keys()) {
        detections.add({ position: [(index - 2) * 1.5, 0, 0.1], color: [0.46, 0.73, 0, 1] });
      }
      const spread = document.querySelector('#detection-spread');
      spread.sizes = Float32Array.from(radii, radius => 2 * radius);
      spread.source = detections;
      document.querySelector('#detection-centers').source = detections;
    </script>
  `
};

/**
 * @summary Render a ray-sampled lidar map with occlusion, surface noise, height and intensity coloring, camera views, and adjustable scan density for autonomous-vehicle perception displays.
 */
export const Lidar = {
  render: () => html`
    <div id="lidar-demo" style="position: relative; min-height: 100%;">
      <nve-scene id="lidar-scene" aria-label="Lidar street scan" style="width: 100%; height: 100%;">
        <nve-scene-camera
          id="lidar-camera-3d"
          behavior="orbit"
          target="[0,0,3.2]"
          distance="66"
          polar-angle="0.9"
          azimuth="-0.88"
          projection="perspective"
          vertical-field-of-view="0.785398163"></nve-scene-camera>
        <nve-scene-camera id="lidar-camera-plan" behavior="top" target="[0,0,0]" heading="-0.75" altitude="100" frustum-height="86" disabled></nve-scene-camera>
        <nve-scene-points id="lidar-cloud" size="2"></nve-scene-points>
      </nve-scene>
      <nve-card
        aria-label="Lidar display controls"
        style="position: absolute; inset-block-start: 16px; inset-inline-start: 16px; width: min(340px, calc(100% - 32px));">
        <nve-card-header>
          <h2 nve-text="heading sm medium">Lidar street scan</h2>
        </nve-card-header>
        <nve-card-content>
          <div nve-layout="column gap:sm">
            <p nve-text="body sm muted"><output id="lidar-count" aria-live="polite">Building scan…</output></p>
            <div nve-layout="row gap:sm align:vertical-center">
              <span nve-text="label sm muted" style="width: 68px; flex: none;">color by</span>
              <nve-button-group id="lidar-color" behavior-select="single" container="flat">
                <nve-button pressed container="flat" size="sm" data-color="height">height</nve-button>
                <nve-button container="flat" size="sm" data-color="intensity">intensity</nve-button>
              </nve-button-group>
            </div>
            <div nve-layout="row gap:sm align:vertical-center">
              <span nve-text="label sm muted" style="width: 68px; flex: none;">view</span>
              <nve-button-group id="lidar-view" behavior-select="single" container="flat">
                <nve-button pressed container="flat" size="sm" data-view="3d">3D</nve-button>
                <nve-button container="flat" size="sm" data-view="plan">plan</nve-button>
              </nve-button-group>
            </div>
            <div nve-layout="row gap:sm align:vertical-center">
              <span nve-text="label sm muted" style="width: 68px; flex: none;">resolution</span>
              <nve-button-group id="lidar-resolution" behavior-select="single" container="flat">
                <nve-button container="flat" size="sm" data-resolution="0.25">0.25×</nve-button>
                <nve-button container="flat" size="sm" data-resolution="0.5">0.5×</nve-button>
                <nve-button container="flat" size="sm" data-resolution="1">1×</nve-button>
                <nve-button pressed container="flat" size="sm" data-resolution="2">2×</nve-button>
              </nve-button-group>
            </div>
            <p nve-text="body sm muted">Drag to orbit · scroll to zoom</p>
          </div>
        </nve-card-content>
      </nve-card>
    </div>
    <script type="module">
      import { POINT } from '@nvidia-elements/scene';
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/core/button/define.js';
      import '@nvidia-elements/core/button-group/define.js';
      import '@nvidia-elements/core/card/define.js';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      const scene = document.querySelector('#lidar-scene');
      const cameras = {
        '3d': scene.querySelector('#lidar-camera-3d'),
        plan: scene.querySelector('#lidar-camera-plan')
      };
      const cloud = document.querySelector('#lidar-cloud');
      const countOutput = document.querySelector('#lidar-count');
      const capacity = 1450000;
      const positions = new Float32Array(capacity * 3);
      const intensities = new Float32Array(capacity);
      let point = 0;
      let seed = 2077;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const between = (minimum, maximum) => minimum + random() * (maximum - minimum);
      const noise = amount => (random() + random() + random() - 1.5) * amount;
      const clamp = value => Math.min(1, Math.max(0, value));
      const add = (x, y, z, intensity) => {
        if (point === capacity) return;
        positions.set([x, y, z], point * 3);
        intensities[point] = clamp(intensity);
        point += 1;
      };
      const boxes = [];
      const spheres = [];
      const cylinders = [];
      const addBox = (minimum, maximum, material) => boxes.push({ minimum, maximum, material });

      for (const side of [-1, 1]) {
        let x = -72;
        while (x < 72) {
          const width = between(8, 14);
          const front = side * between(10.7, 13.1);
          const depth = between(4, 7);
          const height = between(7.5, 18);
          addBox([x, side < 0 ? front - depth : front, 0], [Math.min(74, x + width), side < 0 ? front : front + depth, height], 'building');
          x += width + between(1.1, 3.4);
        }
      }

      const carLocations = [
        [-57, -4.8],
        [-43, 4.8],
        [-28, -4.7],
        [-12, 4.7],
        [5, -4.8],
        [20, 4.8],
        [35, -4.7],
        [49, 4.8],
        [61, -4.8]
      ];
      for (const [x, y] of carLocations) {
        addBox([x - 2.2, y - 0.9, 0.2], [x + 2.2, y + 0.9, 0.85], 'vehicle');
        addBox([x - 1.15, y - 0.76, 0.85], [x + 1.25, y + 0.76, 1.55], 'glass');
      }

      const streetFurniture = [-62, -48, -33, -18, -2, 14, 30, 46, 61];
      for (const [tree, x] of streetFurniture.entries()) {
        const side = tree % 2 === 0 ? -1 : 1;
        const y = side * 8.85;
        cylinders.push({ x, y, radius: 0.18, bottom: 0.2, top: 3.3, material: 'trunk' });
        spheres.push({ center: [x - 0.45, y, 4.15], radius: 1.7, material: 'foliage' });
        spheres.push({ center: [x + 0.65, y + 0.15, 4.35], radius: 1.55, material: 'foliage' });
        spheres.push({ center: [x, y - 0.35 * side, 5.05], radius: 1.45, material: 'foliage' });
      }

      for (const side of [-1, 1]) {
        for (let x = -64; x <= 64; x += 16) {
          cylinders.push({ x, y: side * 9.25, radius: 0.1, bottom: 0.15, top: 6.2, material: 'pole' });
        }
      }

      const boxRange = (origin, direction, box) => {
        let near = 0.01;
        let far = 90;
        for (let axis = 0; axis < 3; axis += 1) {
          if (Math.abs(direction[axis]) < 0.000001) {
            if (origin[axis] < box.minimum[axis] || origin[axis] > box.maximum[axis]) return Infinity;
            continue;
          }
          let first = (box.minimum[axis] - origin[axis]) / direction[axis];
          let second = (box.maximum[axis] - origin[axis]) / direction[axis];
          if (first > second) [first, second] = [second, first];
          near = Math.max(near, first);
          far = Math.min(far, second);
          if (near > far) return Infinity;
        }
        return near;
      };
      const sphereRange = (origin, direction, sphere) => {
        const x = origin[0] - sphere.center[0];
        const y = origin[1] - sphere.center[1];
        const z = origin[2] - sphere.center[2];
        const projection = x * direction[0] + y * direction[1] + z * direction[2];
        const discriminant = projection * projection - (x * x + y * y + z * z - sphere.radius * sphere.radius);
        if (discriminant < 0) return Infinity;
        const range = -projection - Math.sqrt(discriminant);
        return range > 0.01 ? range : Infinity;
      };
      const cylinderRange = (origin, direction, cylinder) => {
        const x = origin[0] - cylinder.x;
        const y = origin[1] - cylinder.y;
        const a = direction[0] * direction[0] + direction[1] * direction[1];
        const b = 2 * (x * direction[0] + y * direction[1]);
        const c = x * x + y * y - cylinder.radius * cylinder.radius;
        const discriminant = b * b - 4 * a * c;
        if (discriminant < 0 || a < 0.000001) return Infinity;
        const range = (-b - Math.sqrt(discriminant)) / (2 * a);
        const z = origin[2] + direction[2] * range;
        return range > 0.01 && z >= cylinder.bottom && z <= cylinder.top ? range : Infinity;
      };
      const groundIntensity = (x, y) => {
        const crosswalk = x > 6 && x < 12 && Math.abs(y) < 6.2 && Math.floor((y + 6.2) / 0.85) % 2 === 0;
        const dashed = Math.abs(Math.abs(y) - 3.05) < 0.1 && (x + 72) % 7 < 3.4;
        const edge = Math.abs(Math.abs(y) - 6.1) < 0.09;
        const curb = Math.abs(Math.abs(y) - 7.15) < 0.14;
        if (crosswalk || dashed || edge) return 0.95;
        if (curb) return 0.62;
        return Math.abs(y) < 7.15 ? 0.12 : 0.31;
      };

      await new Promise(resolve => requestAnimationFrame(resolve));
      const sensorX = Array.from({ length: 17 }, (_, index) => -64 + index * 8);
      const golden = 0.618033988749895;
      for (let ray = 0; ray < 1350000; ray += 1) {
        const origin = [sensorX[ray % sensorX.length], ((ray % 3) - 1) * 0.55, 1.9];
        const azimuth = Math.PI * 2 * ((ray * golden + random() * 0.0015) % 1);
        const elevation = between(-0.31, 0.26) + noise(0.002);
        const horizontal = Math.cos(elevation);
        const direction = [Math.cos(azimuth) * horizontal, Math.sin(azimuth) * horizontal, Math.sin(elevation)];
        let range = direction[2] < -0.0001 ? -origin[2] / direction[2] : Infinity;
        let material = 'ground';
        let surface;
        const groundX = origin[0] + direction[0] * range;
        const groundY = origin[1] + direction[1] * range;
        if (range > 90 || Math.abs(groundX) > 74 || Math.abs(groundY) > 14.5) range = Infinity;
        for (const box of boxes) {
          const candidate = boxRange(origin, direction, box);
          if (candidate < range) {
            range = candidate;
            material = box.material;
            surface = box;
          }
        }
        for (const sphere of spheres) {
          const candidate = sphereRange(origin, direction, sphere);
          if (candidate < range) {
            range = candidate;
            material = sphere.material;
            surface = sphere;
          }
        }
        for (const cylinder of cylinders) {
          const candidate = cylinderRange(origin, direction, cylinder);
          if (candidate < range) {
            range = candidate;
            material = cylinder.material;
            surface = cylinder;
          }
        }
        if (!Number.isFinite(range) || range > 90) continue;
        const measured = range + noise(0.018 + range * 0.0007);
        const x = origin[0] + direction[0] * measured + noise(0.006 + range * 0.00015);
        const y = origin[1] + direction[1] * measured + noise(0.006 + range * 0.00015);
        const z = origin[2] + direction[2] * measured + noise(0.005 + range * 0.0001);
        if (material === 'building') {
          const localX = x - surface.minimum[0];
          const window = localX % 2.65 > 0.55 && localX % 2.65 < 1.95 && z % 3.05 > 1.05 && z % 3.05 < 2.35;
          const door = z < 2.55 && Math.abs(localX - (surface.maximum[0] - surface.minimum[0]) / 2) < 1.1;
          if ((window && random() < 0.74) || (door && random() < 0.88) || random() < 0.015 + range * 0.0007) continue;
          add(x, y, z, window ? 0.08 : 0.44 + noise(0.08));
        } else if (material === 'ground') {
          add(x, y, z, groundIntensity(x, y) + noise(0.035));
        } else if (material === 'foliage') {
          if (random() < 0.32) continue;
          add(x, y, z, 0.3 + random() * 0.24);
        } else {
          const signal = material === 'pole' ? 0.82 : material === 'glass' ? 0.16 : material === 'vehicle' ? 0.58 : 0.38;
          add(x, y, z, signal + noise(0.07));
        }
      }

      for (const side of [-1, 1]) {
        for (let start = -64; start < 64; start += 16) {
          for (let sample = 0; sample < 260; sample += 1) {
            const progress = sample / 260;
            const x = start + progress * 16;
            const sag = Math.sin(progress * Math.PI) * 0.42;
            add(x + noise(0.015), side * 9.25 + noise(0.012), 6.05 - sag + noise(0.012), 0.78);
            add(x + noise(0.015), side * 9.52 + noise(0.012), 5.72 - sag + noise(0.012), 0.72);
          }
        }
      }

      for (let index = point - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        for (let axis = 0; axis < 3; axis += 1) {
          const value = positions[index * 3 + axis];
          positions[index * 3 + axis] = positions[swap * 3 + axis];
          positions[swap * 3 + axis] = value;
        }
        const signal = intensities[index];
        intensities[index] = intensities[swap];
        intensities[swap] = signal;
      }

      const heightPoints = new PointBuffer({ capacity: point });
      const turbo = value => {
        const palette = [
          [0.18, 0.06, 0.28],
          [0.12, 0.38, 0.82],
          [0, 0.78, 0.95],
          [0.2, 0.94, 0.48],
          [0.98, 0.84, 0.08],
          [0.94, 0.12, 0.025]
        ];
        const scaled = clamp(value) * (palette.length - 1);
        const lower = Math.min(palette.length - 2, Math.floor(scaled));
        const mix = scaled - lower;
        return [...palette[lower].map((channel, index) => channel + (palette[lower + 1][index] - channel) * mix), 1];
      };
      for (let index = 0; index < point; index += 1) {
        const offset = index * 3;
        heightPoints.set(index, {
          position: [positions[offset], positions[offset + 1], positions[offset + 2]],
          color: turbo(Math.pow(clamp(Math.max(0, positions[offset + 2]) / 12), 0.72))
        });
      }
      const intensityPoints = new PointBuffer({ capacity: point });
      const intensityBytes = intensityPoints.mutableBytes;
      intensityBytes.set(heightPoints.mutableBytes);
      for (let index = 0; index < point; index += 1) {
        const color = Math.round((0.08 + intensities[index] * 0.92) * 255);
        const offset = index * POINT.stride + 12;
        intensityBytes[offset] = color;
        intensityBytes[offset + 1] = color;
        intensityBytes[offset + 2] = color;
      }
      intensityPoints.setCount(point);

      const applyCamera = view => {
        for (const camera of Object.values(cameras)) camera.disabled = true;
        cameras[view].disabled = false;
      };
      const baseCount = Math.ceil(point / 2);
      let resolution = 2;
      const updateCount = () => {
        cloud.countLimit = Math.min(point, Math.round(baseCount * resolution));
        countOutput.value = cloud.countLimit.toLocaleString() + ' points';
      };
      cloud.source = heightPoints;
      applyCamera('3d');
      updateCount();

      document.querySelector('#lidar-color').addEventListener('click', event => {
        const button = event.composedPath().find(item => item.dataset?.color);
        if (button) cloud.source = button.dataset.color === 'intensity' ? intensityPoints : heightPoints;
      });
      document.querySelector('#lidar-view').addEventListener('click', event => {
        const button = event.composedPath().find(item => item.dataset?.view);
        if (button) applyCamera(button.dataset.view);
      });
      document.querySelector('#lidar-resolution').addEventListener('click', event => {
        const button = event.composedPath().find(item => item.dataset?.resolution);
        if (!button) return;
        resolution = Number(button.dataset.resolution);
        updateCount();
      });
    </script>
  `
};

/**
 * @summary Explore a simulated warehouse scan with one million color points. Orbit and zoom to check forklift clearance and sight lines between pallet racks when planning robot routes.
 */
export const WarehouseScan = {
  render: () => html`
    <nve-scene aria-label="Warehouse scan with one million points, a forklift and three rows of pallet racks" style="height: 100%; min-height: 480px">
      <nve-scene-camera
        behavior="orbit"
        projection="perspective"
        target="[-0.55,-0.7,0.35]"
        distance="26"
        polar-angle="1.04"
        azimuth="-1.12"
        vertical-field-of-view="0.76"></nve-scene-camera>
      <nve-scene-points id="warehouse-scan" size="1.8"></nve-scene-points>
    </nve-scene>
    <script type="module">
      import { PointBuffer } from '@nvidia-elements/scene/points';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/points/define.js';

      const count = 1_000_000;
      const positions = new Float32Array(count * 3);
      const colors = new Uint8Array(count * 4);
      let seed = 2026;
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

      // Allocate samples by surface area, with extra detail on narrow rails and tires.
      const surfaces = [];
      let weight = 0;
      const surface = (area, sample) => {
        weight += area;
        surfaces.push({ end: weight, sample });
      };
      let point = 0;
      const emit = (x, y, z, color, light) => {
        const shade = light * (0.84 + random() * 0.16);
        positions[point * 3] = x + (random() - 0.5) * 0.018;
        positions[point * 3 + 1] = y + (random() - 0.5) * 0.018;
        positions[point * 3 + 2] = z + (random() - 0.5) * 0.018;
        colors[point * 4] = color[0] * shade;
        colors[point * 4 + 1] = color[1] * shade;
        colors[point * 4 + 2] = color[2] * shade;
        colors[point * 4 + 3] = 255;
        point++;
      };

      // Dimensions are in meters. Each box starts at its bottom center.
      const box = ([x, y, z], [width, depth, height], color, density = 1) => {
        const top = width * depth;
        const front = width * height;
        const side = depth * height;
        const area = top + 2 * (front + side);
        surface(area * density, () => {
          const face = random() * area;
          const u = random() - 0.5;
          const v = random() - 0.5;
          if (face < top) {
            emit(x + u * width, y + v * depth, z + height, color, 1);
          } else if (face < top + 2 * front) {
            const sign = face < top + front ? -1 : 1;
            emit(x + u * width, y + (sign * depth) / 2, z + (v + 0.5) * height, color, sign < 0 ? 0.9 : 0.62);
          } else {
            const sign = face < area - side ? -1 : 1;
            emit(x + (sign * width) / 2, y + u * depth, z + (v + 0.5) * height, color, sign < 0 ? 0.78 : 0.66);
          }
        });
      };

      const yellow = [255, 193, 32];
      const steel = [57, 151, 227];
      const charcoal = [61, 76, 94];
      const white = [233, 244, 247];
      const wood = [188, 132, 79];
      const loads = [
        [244, 181, 110],
        [211, 145, 87],
        [70, 198, 193],
        [201, 218, 232]
      ];
      const pallet = (x, y, z, height, color) => {
        box([x, y, z], [1.05, 1.16, 0.13], wood);
        box([x, y, z + 0.13], [1, 1.1, height], color);
        for (const offset of [-0.32, 0.32]) {
          box([x + offset, y, z + 0.13], [0.035, 1.12, height + 0.01], charcoal);
        }
        box([x, y - 0.56, z + height * 0.65], [0.24, 0.01, 0.16], white, 3);
      };

      // Cross aisle, pedestrian crossing and marked travel lanes.
      const concrete = [105, 129, 149];
      surface(20 * 16 * 1.5, () => {
        const x = random() * 20 - 10;
        const y = random() * 16 - 8;
        const underRack = y > -2.1 && y < 7.75 && Math.abs(x - 6.6 * Math.round(x / 6.6)) < 1.25;
        const underTruck = x > -2.2 && x < 1.5 && Math.abs(y + 4.6) < 0.72;
        emit(x, y, 0, concrete, underRack || underTruck ? 0.42 : 1);
      });
      for (const y of [-6.6, -2.6]) box([0, y, 0.02], [20, 0.1, 0], yellow, 5);
      for (let i = 0; i < 9; i++) box([-5, -6.35 + i * 0.44, 0.02], [1.55, 0.22, 0], white, 4);
      for (const x of [-6.6, 0, 6.6]) {
        for (const sign of [-1, 1]) {
          box([x + sign * 1.5, 2.7, 0.02], [0.1, 10.6, 0], yellow, 5);
          for (let post = 0; post <= 4; post++) {
            const foot = [x + sign * 1.12, -2 + post * 2.4, 0];
            box(foot, [0.1, 0.1, 5.2], steel, 2);
            box(foot, [0.18, 0.18, 0.52], yellow, 2);
          }
        }
        for (let tier = 0; tier < 3; tier++) {
          const z = 0.18 + tier * 1.75;
          box([x, 2.8, z], [2.34, 9.7, 0.13], [255, 105, 34]);
          for (let slot = 0; slot < 8; slot++) {
            for (const side of [-1, 1]) {
              if (random() < 0.22) continue;
              const color = loads[Math.floor(random() * loads.length)];
              pallet(x + side * 0.54, -1.4 + slot * 1.2, z + 0.13, 0.65 + random() * 0.65, color);
            }
          }
        }
      }

      // Forklift with an open cab, twin mast rails and a raised pallet.
      const tire = [32, 42, 53];
      const truck = (x, y, z, w, d, h, color) => box([x, y - 4.6, z], [w, d, h], color, 4);
      truck(-1, 0, 0.23, 2.25, 1.18, 0.57, yellow);
      truck(-1.76, 0, 0.8, 0.73, 1.2, 0.48, yellow);
      truck(-1.03, 0, 0.8, 0.62, 0.62, 0.25, charcoal);
      truck(-1.28, 0, 1.05, 0.14, 0.62, 0.58, charcoal);
      truck(-0.86, 0, 2.16, 1.62, 1.25, 0.12, yellow);
      for (const side of [-1, 1]) {
        for (const x of [-1.59, -0.14]) truck(x, side * 0.54, 0.8, 0.09, 0.09, 1.36, charcoal);
        truck(0.22, side * 0.4, 0.12, 0.14, 0.12, 2.85, charcoal);
        truck(0.89, side * 0.32, 0.36, 1.2, 0.1, 0.07, steel);
        for (const x of [-1.7, -0.28]) {
          surface(6, () => {
            const angle = random() * Math.PI * 2;
            const tread = random() < 0.45;
            const radius = tread ? 0.36 : 0.36 * Math.sqrt(random());
            const y = -4.6 + side * (tread ? 0.48 + random() * 0.2 : 0.68);
            emit(x + radius * Math.cos(angle), y, 0.36 + radius * Math.sin(angle), radius < 0.16 ? white : tire, 0.9);
          });
        }
      }
      truck(0.22, 0, 2.85, 0.14, 0.9, 0.12, charcoal);
      pallet(0.91, -4.6, 0.43, 0.89, loads[0]);

      for (const { end, sample } of surfaces) {
        const limit = Math.round((count * end) / weight);
        while (point < limit) sample();
      }
      const layer = document.querySelector('#warehouse-scan');
      const scene = layer.closest('nve-scene');
      if (scene.clientWidth > 0) {
        const camera = scene.querySelector('nve-scene-camera');
        camera.distance = Math.max(camera.distance, (36 * scene.clientHeight) / scene.clientWidth);
      }
      layer.source = new PointBuffer({ capacity: count }).setCount(count);
      layer.publishPlanar(positions, colors);
    </script>
  `
};
