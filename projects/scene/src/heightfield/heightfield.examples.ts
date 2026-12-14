// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
import '@nvidia-elements/scene/heightfield/define.js';
import '@nvidia-elements/scene/lines/define.js';
import '@nvidia-elements/scene/spheres/define.js';

export default {
  title: 'Elements/Scene/Heightfield',
  component: 'nve-scene-heightfield'
};

/**
 * @summary A small elevation grid blends cyan, yellow, and magenta across two smooth peaks. Use this introductory pattern to show per-sample height and color data without obscuring the core grid API.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="Colorful heightfield scene">
      <nve-scene-camera behavior="orbit" target="[0,0,0.5]" distance="8" polar-angle="1" azimuth="-0.7"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-heightfield id="terrain" color="#ffffff"></nve-scene-heightfield>
    </nve-scene>
    <script type="module">
      const c = [0, 255, 255, 255];
      const y = [255, 255, 0, 255];
      const m = [255, 0, 255, 255];

      document.querySelector('#terrain').grid = {
        origin: [-2, -2],
        spacing: 1,
        columns: 5,
        rows: 5,
        heights: new Float32Array([
          0, 0.15, 0.35, 0.2, 0,
          0.15, 0.65, 1.25, 0.75, 0.15,
          0.25, 1.15, 0.55, 1.35, 0.3,
          0.1, 0.55, 0.9, 0.6, 0.15,
          0, 0.1, 0.25, 0.1, 0
        ]),
        colors: new Uint8Array([
          ...c, ...c, ...c, ...m, ...m,
          ...c, ...c, ...m, ...m, ...m,
          ...c, ...y, ...y, ...m, ...m,
          ...y, ...y, ...y, ...y, ...m,
          ...y, ...y, ...y, ...y, ...m
        ])
      };
    </script>
  `
};

/**
 * @summary A synthetic mobile-robot floor scan combines wheel ruts, a loading ramp, an expansion joint, and a localized obstacle. Elevation uses the Virdis scale while a categorical color separates the planned route, a useful pattern for traversability and facility-mapping views.
 */
export const RobotSurvey = {
  render: () => html`
    <section nve-layout="column gap:sm">
      <nve-scene aria-label="Mobile robot warehouse floor survey">
        <nve-scene-camera behavior="orbit" target="[0,-1,0.22]" distance="13" polar-angle="0.95" azimuth="-2"></nve-scene-camera>
        <nve-scene-gridlines></nve-scene-gridlines>
        <nve-scene-heightfield id="robot-survey-terrain" color="#ffffff"></nve-scene-heightfield>
        <nve-scene-lines id="robot-survey-route" width-unit="pixel"></nve-scene-lines>
      </nve-scene>
      <div nve-layout="row gap:sm align:center pad:sm">
        <span nve-text="label sm muted">Lower elevation</span>
        <span aria-hidden="true" style="width: min(240px, 35vw); height: 8px; border-radius: 4px; background: linear-gradient(90deg, var(--nve-sys-visualization-sequential-diverging-virdis-1300), var(--nve-sys-visualization-sequential-diverging-virdis-1000), var(--nve-sys-visualization-sequential-diverging-virdis-700), var(--nve-sys-visualization-sequential-diverging-virdis-500), var(--nve-sys-visualization-sequential-diverging-virdis-300));"></span>
        <span nve-text="label sm muted">Higher elevation</span>
        <span aria-hidden="true" style="width: 12px; height: 4px; border-radius: 2px; background: var(--nve-sys-visualization-categorical-nova);"></span>
        <span nve-text="label sm muted">Planned route</span>
      </div>
    </section>
    <script type="module">
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/heightfield/define.js';
      import '@nvidia-elements/scene/spheres/define.js';
      import '@nvidia-elements/scene/lines/define.js';
      import { getThemeTokens } from '@nvidia-elements/core';
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';

      const terrain = document.querySelector('#robot-survey-terrain');
      const route = document.querySelector('#robot-survey-route');
      const columns = 45;
      const rows = 31;
      const spacing = 0.25;
      const originX = -((columns - 1) * spacing) / 2;
      const originY = -((rows - 1) * spacing) / 2;
      const heights = new Float32Array(columns * rows);
      const colors = new Uint8Array(columns * rows * 4);
      const clamp = value => Math.max(0, Math.min(1, value));
      const smoothstep = value => {
        const sample = clamp(value);
        return sample * sample * (3 - 2 * sample);
      };
      const gaussian = (x, y, centerX, centerY, widthX, widthY) =>
        Math.exp(-(((x - centerX) / widthX) ** 2 + ((y - centerY) / widthY) ** 2));
      const elevation = (x, y) => {
        const floorVariation = 0.017 * Math.sin(x * 1.7) * Math.cos(y * 1.3) + 0.01 * Math.sin((x + y) * 3.1);
        const aisleEnvelope = gaussian(x, 0, -1.4, 0, 4.4, 2.7);
        const wheelRuts =
          -0.065 * aisleEnvelope *
          (Math.exp(-(((y - 0.72) / 0.14) ** 2)) + Math.exp(-(((y + 0.72) / 0.14) ** 2)));
        const expansionJoint = -0.04 * gaussian(x, y, 0.6, 0, 0.1, 3.4);
        const loadingBay = smoothstep((x - 1.9) / 2.4) * smoothstep((3.45 - Math.abs(y)) / 0.55);
        const palletDebris = 0.32 * gaussian(x, y, -1.55, 0.05, 0.48, 0.42);
        return floorVariation + wheelRuts + expansionJoint + loadingBay * 0.62 + palletDebris;
      };

      let minimumHeight = Infinity;
      let maximumHeight = -Infinity;
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column;
          const x = originX + column * spacing;
          const y = originY + row * spacing;
          const height = elevation(x, y);
          heights[index] = height;
          minimumHeight = Math.min(minimumHeight, height);
          maximumHeight = Math.max(maximumHeight, height);
        }
      }

      const tokens = getThemeTokens();
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorContext = colorCanvas.getContext('2d', { willReadFrequently: true });

      const resolveColor = token => {
        const value = tokens[token];
        if (!value) throw new Error('Missing visualization token: ' + token);
        colorContext.fillStyle = value;
        colorContext.fillRect(0, 0, 1, 1);
        return colorContext.getImageData(0, 0, 1, 1).data;
      };
      const palette = [1300, 1000, 700, 500, 300].map(stop =>
        resolveColor('--nve-sys-visualization-sequential-diverging-virdis-' + stop)
      );
      const colorAt = sample => {
        const position = clamp(sample) * (palette.length - 1);
        const startIndex = Math.min(Math.floor(position), palette.length - 2);
        const mix = position - startIndex;
        const start = palette[startIndex];
        const end = palette[startIndex + 1];
        return [
          Math.round(start[0] + (end[0] - start[0]) * mix),
          Math.round(start[1] + (end[1] - start[1]) * mix),
          Math.round(start[2] + (end[2] - start[2]) * mix),
          255
        ];
      };

      const heightRange = maximumHeight - minimumHeight;
      for (let index = 0; index < heights.length; index += 1) {
        colors.set(colorAt((heights[index] - minimumHeight) / heightRange), index * 4);
      }
      terrain.grid = { origin: [originX, originY], spacing, columns, rows, heights, colors };

      const routeSamples = 48;
      const routePoints = new Float32Array(routeSamples * 3);
      for (let index = 0; index < routeSamples; index += 1) {
        const progress = index / (routeSamples - 1);
        const x = originX + 0.4 + progress * 9.8;
        const obstacleDetour = -0.95 * Math.exp(-(((x + 1.55) / 0.85) ** 2));
        routePoints[index * 3] = x;
        routePoints[index * 3 + 1] = -0.15 + obstacleDetour;
      }

      const routeColor = resolveColor('--nve-sys-visualization-categorical-nova');
      const drapedRoute = terrain.drapeToSurface(routePoints, 0.055);
      const routeVertices = new LineVertexBuffer({ capacity: routeSamples });
      for (let index = 0; index < routeSamples; index += 1) {
        routeVertices.set(index, {
          position: [drapedRoute[index * 3], drapedRoute[index * 3 + 1], drapedRoute[index * 3 + 2]],
          color: [routeColor[0] / 255, routeColor[1] / 255, routeColor[2] / 255, 1],
          width: 4
        });
      }
      route.source = routeVertices;
    </script>
  `
};

/**
 * @summary Inspect a simulated Martian crater field for a rover survey. Select a point on the terrain or adjust its coordinates to read elevation and slope on the visible surface.
 */
export const TerrainExplorer = {
  render: () => html`
    <div id="crater-survey" nve-layout="column gap:md pad:md">
      <nve-scene aria-label="Select a point on the Martian crater field to measure elevation and slope" style="width: 100%; aspect-ratio: 1.6; max-height: 420px; background: #101624">
        <nve-scene-camera behavior="orbit" target="[0,0,-7]" distance="145" polar-angle="0.75" azimuth="-1.28"></nve-scene-camera>
        <nve-scene-heightfield interactive color="white"></nve-scene-heightfield>
        <nve-scene-spheres source='[{"size":[3,3,3],"color":"#31efff"}]'></nve-scene-spheres>
      </nve-scene>
      <div nve-layout="grid span-items:6 gap:md">
        <label nve-layout="column gap:xs" nve-text="label">East (m) <input type="range" min="-60" max="60" step="0.1" value="8" style="width: 100%" /></label>
        <label nve-layout="column gap:xs" nve-text="label">North (m) <input type="range" min="-40" max="40" step="0.1" value="4" style="width: 100%" /></label>
      </div>
      <output aria-label="Survey point" nve-text="body sm"></output>
    </div>
    <script type="module">
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/heightfield/define.js';
      import '@nvidia-elements/scene/spheres/define.js';

      const demo = document.querySelector('#crater-survey');
      const terrain = demo.querySelector('nve-scene-heightfield');
      const pin = demo.querySelector('nve-scene-spheres');
      const [east, north] = demo.querySelectorAll('input');
      function crater(x, y, radius) {
        const r = Math.hypot(x, y) / radius;
        return radius * (0.15 * Math.exp(-30 * (r - 1) ** 2) - 0.4 * Math.max(0, 1 - r * r));
      }
      const colors = new Uint8Array(241 * 161 * 4);
      const heights = Float32Array.from({ length: 241 * 161 }, (_, i) => {
        const x = (i % 241) / 2 - 60;
        const y = Math.floor(i / 241) / 2 - 40;
        const dunes = 1.6 * Math.sin(x / 9 + y / 6) + 0.3 * Math.cos(x + 2 * Math.sin(y / 5)) * Math.sin(y / 12);
        const z = dunes + crater(x + 14, y - 5, 24) + crater(x - 28, y + 12, 13) + crater(x - 40, y - 18, 8) + crater(x + 41, y + 22, 6);
        colors.set([180 + 11 * z, 96 + 8 * z, 56 + 4 * z, 255], i * 4);
        return z;
      });
      terrain.grid = { origin: [-60, -40], spacing: 0.5, columns: 241, rows: 161, heights, colors };
      await terrain.loadComplete;
      function inspect(point) {
        if (point) [east.value, north.value] = point;
        const x = east.valueAsNumber;
        const y = north.valueAsNumber;
        const z = terrain.surfaceHeightAt(x, y);
        const slope = terrain.surfaceSlopeAt(x, y) * 180 / Math.PI;
        pin.source.at(0).position.set(x, y, z + 1.5);
        pin.publish();
        demo.querySelector('output').value = '(' + x + ', ' + y + ') · Elevation ' + Math.round(z * 10) / 10 + ' m · Slope ' + slope.toFixed(1) + '°';
      }
      terrain.addEventListener('nve-scene-click', event => inspect(event.detail.worldPosition));
      demo.addEventListener('input', () => inspect());
      inspect();
    </script>
  `
};
