// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/range/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
import '@nvidia-elements/scene/polygon/define.js';

export default {
  title: 'Elements/Scene/Polygon',
  component: 'nve-scene-polygon'
};

/**
 * @summary Three scaled polygon geometries show an arrow, holed octagon, and upside-down T against an orbitable reference grid. Use separate polygon elements when each surface needs its own topology and base color.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="Upward arrow, octagon, and upside-down T polygons">
      <nve-scene-camera behavior="orbit" target="[0,0,0]" distance="8"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-polygon color="cyan" geometry='{"outer":[[-0.25,-1.2],[0.25,-1.2],[0.25,0],[0.8,0],[0,1.2],[-0.8,0],[-0.25,0]]}' source='[{"position":[-2.2,0,0.01],"scale":[0.5,0.5,1]}]'>
      </nve-scene-polygon>
      <nve-scene-polygon color="magenta" geometry='{"outer":[[-1.2,0.5],[-1.2,-0.5],[-0.5,-1.2],[0.5,-1.2],[1.2,-0.5],[1.2,0.5],[0.5,1.2],[-0.5,1.2]],"holes":[[[-0.35,0.35],[0.35,0.35],[0.35,-0.35],[-0.35,-0.35]]]}' source='[{"position":[0,0,0.01],"scale":[0.5,0.5,1]}]'>
      </nve-scene-polygon>
      <nve-scene-polygon color="yellow" geometry='{"outer":[[-0.8,-1.2],[0.8,-1.2],[0.8,-0.6],[0.3,-0.6],[0.3,1.2],[-0.3,1.2],[-0.3,-0.6],[-0.8,-0.6]]}' source='[{"position":[2.2,0,0.01],"scale":[0.5,0.5,1]}]'>
      </nve-scene-polygon>
    </nve-scene>
  `
};

/**
 * @summary Three polygon instances share one geometry while a packed buffer supplies their transforms and colors. Use a MarkerBuffer for large or frequently updated instance sets.
 */
export const BufferSource = {
  render: () => html`
    <nve-scene aria-label="three buffered arrow polygons">
      <nve-scene-camera behavior="orbit" target="[0,0,0]" distance="8"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-polygon id="buffered-polygons"></nve-scene-polygon>
    </nve-scene>
    <script type="module">
      import { MarkerBuffer } from '@nvidia-elements/scene';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/polygon/define.js';
      import '@nvidia-elements/scene/scene/define.js';

      const polygon = document.querySelector('#buffered-polygons');
      polygon.color = 'white';
      polygon.geometry = {
        outer: [[-0.25, -1.2], [0.25, -1.2], [0.25, 0], [0.8, 0], [0, 1.2], [-0.8, 0], [-0.25, 0]]
      };

      const markers = new MarkerBuffer({ capacity: 3 });
      markers.add({ position: [-2.2, 0, 0.01], scale: [0.5, 0.5, 1], color: 'cyan' });
      markers.add({ position: [0, 0, 0.01], scale: [0.5, 0.5, 1], color: 'magenta' });
      markers.add({ position: [2.2, 0, 0.01], scale: [0.5, 0.5, 1], color: 'yellow' });
      polygon.source = markers;
    </script>
  `
};

/**
 * @summary Adjust the clearance around warehouse walls and pallet stacks. Use a polygon with one hole per stack to map the remaining travel area for a mobile robot.
 */
export const WarehouseClearance = {
  render: () => html`
    <div id="warehouse-clearance" nve-layout="column gap:md pad:md">
      <nve-scene aria-label="Teal travel area and amber clearance zones around six pallet stacks" style="width: 100%; aspect-ratio: 1.6; max-height: 420px; background: #0b1624">
        <nve-scene-camera behavior="orbit" projection="perspective" distance="23" polar-angle="0.73" azimuth="-1.3"></nve-scene-camera>
        <nve-scene-polygon color="#eda83b" geometry='{"outer":[[-9,-6],[9,-6],[9,6],[-9,6]]}'></nve-scene-polygon>
        <nve-scene-polygon id="travel-area" color="#167e80" source='[{"position":[0,0,0.01]}]'></nve-scene-polygon>
        <nve-scene-polygon color="#b6f5ec" geometry='{"outer":[[-0.5,-0.35],[0,-0.35],[0.5,0],[0,0.35],[-0.5,0.35],[0,0]]}' source='[{"position":[-5,0,0.02]},{"position":[0,0,0.02]},{"position":[5,0,0.02]}]'></nve-scene-polygon>
        <nve-scene-body>
          <nve-scene-shape position="[0,0,0.1]" scale="[3,1.6,0.2]" color="#895d3b"></nve-scene-shape>
          <nve-scene-shape position="[-0.74,0,0.85]" scale="[1.42,1.5,1.3]" color="#becfe2"></nve-scene-shape>
          <nve-scene-shape position="[0.74,0,0.7]" scale="[1.42,1.5,1]" color="#92aed0"></nve-scene-shape>
          <nve-scene-shape position="[-0.74,0,0.85]" scale="[0.1,1.52,1.32]" color="#35465c"></nve-scene-shape>
          <nve-scene-shape position="[0.74,0,0.7]" scale="[0.1,1.52,1.02]" color="#35465c"></nve-scene-shape>
        </nve-scene-body>
      </nve-scene>
      <nve-range>
        <label for="clearance">Clearance <output for="clearance"></output></label>
        <input id="clearance" type="range" min="0.1" max="0.9" step="0.05" value="0.5" />
      </nve-range>
    </div>
    <script type="module">
      import { MarkerBuffer } from '@nvidia-elements/scene';
      import '@nvidia-elements/core/range/define.js';
      import '@nvidia-elements/scene/body/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/polygon/define.js';

      const demo = document.querySelector('#warehouse-clearance');
      const slider = demo.querySelector('input');
      const stacks = [-5, 0, 5].flatMap(x => [-2.5, 2.5].map(y => ({ position: [x, y, 0] })));
      demo.querySelector('nve-scene-body').source = new MarkerBuffer({ records: stacks });
      const rectangle = (x, y, w, h) => [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
      function updateArea() {
        const margin = slider.valueAsNumber;
        const outer = rectangle(0, 0, 9 - margin, 6 - margin);
        const holes = stacks.map(({ position: [x, y] }) => rectangle(x, y, 1.5 + margin, 0.8 + margin));
        demo.querySelector('#travel-area').geometry = { outer, holes };
        const area = (18 - 2 * margin) * (12 - 2 * margin) - holes.length * (3 + 2 * margin) * (1.6 + 2 * margin);
        demo.querySelector('output').value = margin.toFixed(2) + ' m · ' + area.toFixed(1) + ' m² available';
      }
      slider.addEventListener('input', updateArea);
      updateArea();
    </script>
  `
};
