// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { html } from 'lit';
import '@nvidia-elements/core/range/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/frame/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
import '@nvidia-elements/scene/triangles/define.js';

export default {
  title: 'Elements/Scene/Triangles',
  component: 'nve-scene-triangles'
};

/**
 * @summary A centered, multicolor triangle provides a minimal spatial reference. Use it to verify geometry placement and color interpolation.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="example triangles">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-triangles id="example-triangles"></nve-scene-triangles>
    </nve-scene>
    <script type="module">
      import { TriangleVertexBuffer } from '@nvidia-elements/scene/triangles';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/triangles/define.js';

      const vertices = new TriangleVertexBuffer({ capacity: 3 });
      vertices.set(0, { position: [-0.75, -0.5, 0.05], color: [0, 1, 1, 1] });
      vertices.set(1, { position: [0.75, -0.5, 0.05], color: [1, 0, 1, 1] });
      vertices.set(2, { position: [0, 1, 0.05], color: [1, 1, 0, 1] });
      document.querySelector('#example-triangles').source = vertices;
    </script>
  `
};

/**
 * @summary An unlit, per-vertex-color driving corridor streams as triangle-list records. Use ranged publication for transient planning or perception overlays that change frequently.
 */
export const Path = {
  render: () => html`
    <nve-scene aria-label="planned driving corridor">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-triangles id="driving-corridor"></nve-scene-triangles>
    </nve-scene>
    <script type="module">
      import { TriangleVertexBuffer } from '@nvidia-elements/scene/triangles';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/triangles/define.js';

      const corridor = document.querySelector('#driving-corridor');
      const sections = [
        { left: [-1.3, -2.5, 0.02], right: [1.3, -2.5, 0.02], color: [0.46, 0.72, 0, 0.35] },
        { left: [-1.1, -1.1, 0.02], right: [1.1, -1.1, 0.02], color: [0.46, 0.72, 0, 0.45] },
        { left: [-0.8, 0.35, 0.02], right: [1.15, 0.5, 0.02], color: [0.93, 0.72, 0, 0.55] },
        { left: [-0.25, 1.8, 0.02], right: [1.35, 2.2, 0.02], color: [0.86, 0.31, 0.31, 0.65] }
      ];
      const vertices = sections.slice(0, -1).flatMap((section, index) => {
        const next = sections[index + 1];
        return [
          { position: section.left, color: section.color },
          { position: section.right, color: section.color },
          { position: next.right, color: next.color },
          { position: section.left, color: section.color },
          { position: next.right, color: next.color },
          { position: next.left, color: next.color }
        ];
      });
      const buffer = new TriangleVertexBuffer({ capacity: vertices.length });
      vertices.forEach((vertex, index) => buffer.set(index, vertex));
      corridor.source = buffer;

      // On a later planning cycle, mutate affected records and call corridor.publish({ start, count }).
    </script>
  `
};

/**
 * @summary Replay a simulated multibeam sonar survey along a quay. Connect adjacent returns to map the seabed and vertical wall while preserving gaps in sensor coverage.
 */
export const SonarSurvey = {
  render: () => html`
    <div id="sonar-survey" nve-layout="column gap:md pad:md">
      <nve-scene aria-label="Survey boat and sonar fan mapping a blue seabed and an amber quay wall" style="width: 100%; aspect-ratio: 1.6; max-height: 420px; background: #081627">
        <nve-scene-camera behavior="orbit" target="[0,-1,-5.3]" distance="26" polar-angle="1" azimuth="-0.74"></nve-scene-camera>
        <nve-scene-triangles id="seabed"></nve-scene-triangles>
        <nve-scene-triangles id="sonar-fan"></nve-scene-triangles>
        <nve-scene-frame name="boat">
          <nve-scene-cubes source='[{"position":[0,-0.65,0],"size":[3,0.45,0.6],"color":"#ff8c24"},{"position":[0,0.65,0],"size":[3,0.45,0.6],"color":"#ff8c24"}]'></nve-scene-cubes>
          <nve-scene-cubes source='[{"position":[0,0,0.36],"size":[2,1.6,0.22],"color":"#eef6ff"},{"position":[-0.3,0,0.72],"size":[1.1,0.9,0.52],"color":"#407095"}]'></nve-scene-cubes>
        </nve-scene-frame>
      </nve-scene>
      <nve-range>
        <label for="sonar-ping">Survey distance <output for="sonar-ping"></output></label>
        <input id="sonar-ping" type="range" min="0" max="40" value="34" />
      </nve-range>
    </div>
    <script type="module">
      import { TriangleVertexBuffer } from '@nvidia-elements/scene/triangles';
      import '@nvidia-elements/core/range/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/cubes/define.js';
      import '@nvidia-elements/scene/frame/define.js';
      import '@nvidia-elements/scene/triangles/define.js';

      const demo = document.querySelector('#sonar-survey');
      const slider = demo.querySelector('input');
      const bed = demo.querySelector('#seabed');
      const scans = Array.from({ length: Number(slider.max) + 1 }, (_, i) => Array.from({ length: i >= 10 && i <= 15 ? 21 : 25 }, (_, j) => {
        const ray = Math.tan((12 - j) * Math.PI / 48);
        const depth = 5.5 + Math.sin(i / 4 + j / 5) + 0.6 * Math.cos(j / 3);
        const wall = depth * ray > 3;
        const z = wall ? -3 / ray : -depth;
        return { position: [i / 2 - 10, -z * ray, z], color: wall ? [1, 0.75 + z / 16, 0.16, 1] : [0.05, (8 + z) / 5, 0.76, 1] };
      }));
      const strips = scans.slice(1).map((row, i) => row.slice(1, scans[i].length).flatMap((hit, j) =>
        [scans[i][j], row[j], hit, scans[i][j], hit, scans[i][j + 1]]));
      bed.source = new TriangleVertexBuffer({ records: strips.flat() });
      function seek() {
        const ping = slider.valueAsNumber;
        const position = [ping / 2 - 10, 0, 0];
        demo.querySelector('nve-scene-frame').position = position;
        const row = scans[ping].map(({ position }, j) => ({ position, color: [0.33, 0.91, 1, j % 2 ? 0.1 : 0.6] }));
        bed.countLimit = strips.slice(0, ping).reduce((count, strip) => count + strip.length, 0);
        const fan = row.slice(1).flatMap((point, j) => [{ position, color: [0.72, 1, 1, 0.93] }, row[j], point]);
        demo.querySelector('#sonar-fan').source = new TriangleVertexBuffer({ records: fan });
        demo.querySelector('output').value = ping / 2 + ' m · ' + (-row[12].position[2]).toFixed(1) + ' m deep';
      }
      slider.addEventListener('input', seek);
      seek();
    </script>
  `
};
