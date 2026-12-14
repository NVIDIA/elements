// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/range/define.js';
import '@nvidia-elements/core/select/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
import '@nvidia-elements/scene/lines/define.js';
import '@nvidia-elements/scene/scene/define.js';

export default {
  title: 'Elements/Scene/Lines',
  component: 'nve-scene-lines'
};

/**
 * @summary Strip, loop, and segments layers show the three connectivity options. Use topology to describe how one vertex stream forms paths without duplicating loop endpoints or splitting independent segments into separate layers.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="Line topology examples" style="min-height: 480px">
      <nve-scene-camera behavior="orbit" target="[0,0,0]"></nve-scene-camera>
      <nve-scene-gridlines count="8"></nve-scene-gridlines>
      <nve-scene-lines id="topology-strip" width-unit="pixel"></nve-scene-lines>
      <nve-scene-lines id="topology-loop" topology="loop" width-unit="pixel"></nve-scene-lines>
      <nve-scene-lines id="topology-circle" topology="loop" width-unit="pixel"></nve-scene-lines>
      <nve-scene-lines id="topology-segments" topology="segments" width-unit="pixel"></nve-scene-lines>
    </nve-scene>
    <script type="module">
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/lines/define.js';

      const setVertices = (id, records) => {
        const vertices = new LineVertexBuffer({ capacity: records.length });
        records.forEach((record, index) => vertices.set(index, record));
        document.querySelector('#' + id).source = vertices;
      };

      const cyan = [0, 1, 1, 1];
      const magenta = [1, 0, 1, 1];
      const yellow = [1, 1, 0, 1];
      setVertices('topology-strip', [
        { position: [-3.5, 2.5, 0.05], color: cyan, width: 5 },
        { position: [-2, 1.2, 0.05], color: cyan, width: 5 },
        { position: [-0.5, 2.5, 0.05], color: cyan, width: 5 }
      ]);
      setVertices('topology-loop', [
        { position: [1, 1.2, 0.05], color: magenta, width: 5 },
        { position: [3.5, 1.2, 0.05], color: magenta, width: 5 },
        { position: [2.25, 3.2, 0.05], color: magenta, width: 5 }
      ]);
      setVertices(
        'topology-circle',
        Array.from({ length: 32 }, (_, index) => {
          const angle = (index / 32) * Math.PI * 2;
          return {
            position: [-2 + Math.cos(angle) * 0.9, -1.8 + Math.sin(angle) * 0.9, 0.05],
            color: yellow,
            width: 5
          };
        })
      );
      setVertices('topology-segments', [
        { position: [0.5, -2.7, 0.05], color: cyan, width: 5 },
        { position: [3.5, -2.7, 0.05] },
        { position: [0.5, -1.8, 0.05], color: magenta, width: 5 },
        { position: [3.5, -1.8, 0.05] },
        { position: [0.5, -0.9, 0.05], color: yellow, width: 5 },
        { position: [3.5, -0.9, 0.05] }
      ]);
    </script>
  `
};

/**
 * @summary One strip varies color, width, and dash pattern by outgoing segment and uses zero width as a break. Use record styles for telemetry categories or planned-path states while retaining one streamed buffer.
 */
export const SegmentStyles = {
  render: () => html`
    <nve-scene aria-label="Styled line segments" style="min-height: 480px">
      <nve-scene-camera behavior="orbit" target="[0,0,0]"></nve-scene-camera>
      <nve-scene-gridlines count="8"></nve-scene-gridlines>
      <nve-scene-lines id="styled-path" width-unit="pixel"></nve-scene-lines>
    </nve-scene>
    <script type="module">
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/lines/define.js';

      const cyan = [0, 1, 1, 1];
      const magenta = [1, 0, 1, 1];
      const yellow = [1, 1, 0, 1];
      const records = [
        { position: [-4, 1, 0.05], color: cyan, width: 3 },
        { position: [-2, 2, 0.05], color: cyan, width: 8, dash: 18, gap: 10 },
        { position: [0, 1, 0.05], width: 0 },
        { position: [1, -1, 0.05], color: magenta, width: 5 },
        { position: [4, -1, 0.05] }
      ];
      const vertices = new LineVertexBuffer({ capacity: records.length });
      records.forEach((record, index) => vertices.set(index, record));
      document.querySelector('#styled-path').source = vertices;
    </script>
  `
};

/**
 * @summary Two route markers compare a display-stable overlay with geometry that scales as the camera moves. Use this pattern when an interface combines screen annotations and spatial measurements.
 */
export const WidthUnits = {
  render: () => html`
    <nve-scene aria-label="Pixel and world line widths" style="min-height: 480px">
      <nve-scene-camera behavior="orbit" target="[0,0,0]" distance="9"></nve-scene-camera>
      <nve-scene-gridlines count="8"></nve-scene-gridlines>
      <nve-scene-lines id="pixel-width" width-unit="pixel"></nve-scene-lines>
      <nve-scene-lines id="world-width"></nve-scene-lines>
    </nve-scene>
    <script type="module">
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/lines/define.js';

      const cyan = [0, 1, 1, 1];
      const yellow = [1, 1, 0, 1];
      const setSegment = (id, start, end, style) => {
        const vertices = new LineVertexBuffer({ capacity: 2 });
        vertices.set(0, { position: start, ...style });
        vertices.set(1, { position: end });
        document.querySelector('#' + id).source = vertices;
      };
      setSegment('pixel-width', [-3, -2, 0.05], [-3, 2, 0.05], {
        color: cyan,
        width: 8
      });
      setSegment('world-width', [3, -2, 0.05], [3, 2, 0.05], {
        color: yellow,
        normal: [0, 0, 1],
        width: 0.25
      });
    </script>
  `
};

/**
 * @summary A streaming line traces recent position samples with one reusable buffer. Use this pattern for continuous telemetry that updates only changed records.
 */
export const StreamingTrail = {
  render: () => html`
    <nve-scene id="streaming-trail-scene" aria-label="Autonomous mobile robot route history" style="min-height: 480px">
      <nve-scene-camera behavior="orbit" target="[0,0,0]"></nve-scene-camera>
      <nve-scene-gridlines count="12"></nve-scene-gridlines>
      <nve-scene-lines id="streaming-trail" width-unit="pixel"></nve-scene-lines>
    </nve-scene>
    <script type="module">
      import { LINE_VERTEX } from '@nvidia-elements/scene';
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/lines/define.js';

      const scene = document.querySelector('#streaming-trail-scene');
      const trail = scene.querySelector('#streaming-trail');
      const maxSamples = 96;
      const initialSamples = 16;
      const sampleInterval = 80;
      const vertices = new LineVertexBuffer({ capacity: maxSamples });
      const colorOffset = LINE_VERTEX.fields.color.offset;
      const aisleRoute = [[-5, -4], [4, -4], [4, 1], [-1, 1], [-1, 4], [-5, 4]];
      const magenta = [1, 0, 1, 1];
      let sampleCount = 0;
      let previousSampleTime = (initialSamples - 1) * sampleInterval;

      trail.countLimit = 0;
      trail.source = vertices;

      function positionAt(time) {
        const progress = time / 2600;
        const segment = Math.floor(progress) % aisleRoute.length;
        const next = (segment + 1) % aisleRoute.length;
        const segmentProgress = progress % 1;
        const [startX, startY] = aisleRoute[segment];
        const [endX, endY] = aisleRoute[next];
        return [startX + (endX - startX) * segmentProgress, startY + (endY - startY) * segmentProgress, 0.05];
      }

      function updateAlphas() {
        for (let index = 0; index < sampleCount; index += 1) {
          const alpha = 0.1 + 0.9 * (sampleCount === 1 ? 1 : index / (sampleCount - 1));
          vertices.mutableBytes[index * LINE_VERTEX.stride + colorOffset + 3] = Math.round(alpha * 255);
        }
      }

      function appendSample(position) {
        if (sampleCount === maxSamples) {
          vertices.mutableBytes.copyWithin(0, LINE_VERTEX.stride);
          sampleCount -= 1;
        }
        vertices.set(sampleCount, { position, color: magenta, width: 6 });
        sampleCount += 1;
        updateAlphas();
        trail.publish({ activeCount: sampleCount, count: sampleCount, start: 0 });
        trail.countLimit = sampleCount;
      }

      for (let index = 0; index < initialSamples; index += 1) {
        vertices.set(index, {
          position: positionAt(index * sampleInterval),
          color: magenta,
          width: 6
        });
      }
      sampleCount = initialSamples;
      updateAlphas();
      trail.publish({ activeCount: sampleCount, count: sampleCount, start: 0 });
      trail.countLimit = sampleCount;

      let animationStartTime;
      requestAnimationFrame(function stream(time) {
        if (!scene.isConnected) return;
        animationStartTime ??= time - initialSamples * sampleInterval;
        const elapsed = time - animationStartTime;
        if (elapsed - previousSampleTime >= sampleInterval) {
          appendSample(positionAt(elapsed));
          previousSampleTime = elapsed;
        }
        requestAnimationFrame(stream);
      });
    </script>
  `
};

/**
 * @summary Compare a drone's simulated descent with a dashed approach path. Adjust lateral drift to see where the flight leaves a four-meter corridor.
 */
export const DroneApproach = {
  render: () => html`
    <div id="drone-approach" nve-layout="column gap:md pad:md">
      <nve-scene aria-label="Drone descent through five approach gates to a landing pad" style="height: 420px; background: #0b1624">
        <nve-scene-camera behavior="orbit" target="[1,0,2.6]" distance="26" polar-angle="1.02" azimuth="-1.07"></nve-scene-camera>
        <nve-scene-gridlines spacing="2" count="14" style="--color: #263c53"></nve-scene-gridlines>
        <nve-scene-lines id="pad" topology="loop" width-unit="pixel"></nve-scene-lines>
        <nve-scene-lines id="guides" topology="segments" width-unit="pixel"></nve-scene-lines>
        <nve-scene-lines id="flight" topology="strip" width-unit="pixel"></nve-scene-lines>
      </nve-scene>
      <nve-range>
        <label for="approach-drift">Peak lateral drift <output for="approach-drift"></output></label>
        <input id="approach-drift" type="range" min="-4" max="4" step="0.1" value="3" />
      </nve-range>
    </div>
    <script type="module">
      import '@nvidia-elements/core/range/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/lines/define.js';
      import { LineVertexBuffer } from '@nvidia-elements/scene/lines';

      const demo = document.querySelector('#drone-approach');
      const drift = demo.querySelector('input');
      const pad = [[8,-2,0.05], [12,-2,0.05], [12,2,0.05], [8,2,0.05]];
      demo.querySelector('#pad').source = new LineVertexBuffer({ records: pad.map(position => ({ position, color: '#ffcd56', width: 3 })) });
      const guides = [];
      const segment = (position, end, color, dash = 0) => {
        guides.push({ position, color, width: 2, dash, gap: dash / 2 }, { position: end });
      };
      for (const x of [9.4, 10.6]) segment([x,-1,0.05], [x,1,0.05], 'white');
      segment([9.4,0,0.05], [10.6,0,0.05], 'white');
      const altitude = x => (10 - x) * 0.4 + 0.1;
      segment([-10,0,altitude(-10)], [10,0,altitude(10)], 'white', 9);
      for (let x = -8; x <= 8; x += 4) {
        const z = altitude(x);
        for (const side of [-1, 1]) {
          segment([x,2 * side,z - 0.7], [x,2 * side,z + 0.7], '#47c6ff');
          segment([x,-2,z + side * 0.7], [x,2,z + side * 0.7], '#47c6ff');
        }
      }
      demo.querySelector('#guides').source = new LineVertexBuffer({ records: guides });
      const flight = demo.querySelector('#flight');
      const path = new LineVertexBuffer({ capacity: 101 });
      flight.source = path;
      const inside = [0.58, 0.88, 0.29, 1], outside = [1, 0.44, 0.35, 1];
      function updatePath() {
        const peak = drift.valueAsNumber;
        for (let i = 0; i <= 100; i++) {
          const x = i / 5 - 10;
          const y = peak * Math.sin(Math.PI * i / 100) ** 2;
          path.set(i, { position: [x,y,altitude(x)], color: Math.abs(y) > 2 ? outside : inside, width: 5 });
        }
        flight.publish();
        demo.querySelector('output').value = peak.toFixed(1) + ' m · ' + (Math.abs(peak) > 2 ? 'Outside corridor' : 'Within corridor');
      }
      drift.addEventListener('input', updatePath);
      updatePath();
    </script>
  `
};
