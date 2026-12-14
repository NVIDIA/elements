// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/range/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/gridlines/define.js';

export default {
  title: 'Elements/Scene/Mesh',
  component: 'nve-scene-mesh'
};

/**
 * @summary Define indexed, lit mesh geometry once and reuse it with instance transforms. Use for persistent robot or environment assets that need normals, textures, or efficient instancing.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="example mesh">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-mesh id="example-mesh" source='[{"position":[-1.25,0,0.6],"color":"cyan"},{"position":[1.25,0,0.6],"orientation":[0,0,0.382683,0.92388],"scale":[0.75,0.75,1.25],"color":"magenta"}]'>
      </nve-scene-mesh>
      <script type="module">
        const mesh = document.querySelector('#example-mesh');
        mesh.geometry = {
          positions: new Float32Array([0, 0, 0.75, 0.7, 0, 0, 0, 0.5, 0, -0.7, 0, 0, 0, -0.5, 0, 0, 0, -0.45]),
          normals: new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1]),
          indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4])
        };
      </script>
    </nve-scene>
  `
};

/**
 * @summary Mesh instances supplied by a packed buffer reproduce the declarative scene while sharing one geometry. Use a MarkerBuffer for large or frequently updated instance sets.
 */
export const BufferSource = {
  render: () => html`
    <nve-scene aria-label="buffered example mesh">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-mesh id="buffered-example-mesh"></nve-scene-mesh>
      <script type="module">
        import { MarkerBuffer } from '@nvidia-elements/scene';
        import '@nvidia-elements/scene/camera/define.js';
        import '@nvidia-elements/scene/gridlines/define.js';
        import '@nvidia-elements/scene/mesh/define.js';
        import '@nvidia-elements/scene/scene/define.js';

        const mesh = document.querySelector('#buffered-example-mesh');
        mesh.geometry = {
          positions: new Float32Array([0, 0, 0.75, 0.7, 0, 0, 0, 0.5, 0, -0.7, 0, 0, 0, -0.5, 0, 0, 0, -0.45]),
          normals: new Float32Array([0, 0, 1, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1]),
          indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4])
        };

        const markers = new MarkerBuffer({ capacity: 2 });
        markers.add({ position: [-1.25, 0, 0.6], color: 'cyan' });
        markers.add({
          position: [1.25, 0, 0.6],
          orientation: [0, 0, 0.382683, 0.92388],
          scale: [0.75, 0.75, 1.25],
          color: 'magenta'
        });
        mesh.source = markers;
      </script>
    </nve-scene>
  `
};

/**
 * @summary Publish partial mesh deformations from a reused producer array without replacing the GPU buffers.
 */
export const GeometryUpdates = {
  render: () => html`
    <nve-scene aria-label="Atomic mesh geometry updates" style="min-height: 360px">
      <nve-scene-camera behavior="orbit" distance="5"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-mesh id="updated-mesh" color="cyan"></nve-scene-mesh>
    </nve-scene>
    <script type="module">
      const mesh = document.querySelector('#updated-mesh');
      const positions = new Float32Array([-1, -1, 0.2, 1, -1, 0.2, -1, 1, 0.2, 1, 1, 0.2]);
      const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
      mesh.geometry = { indices, positions };
      let raised = false;

      function deformGeometry() {
        raised = !raised;
        positions[8] = positions[11] = raised ? 0.8 : 0.2;
        mesh.publishGeometry({ attribute: 'positions', count: 2, start: 2 });
        if (mesh.isConnected) setTimeout(deformGeometry, 1800);
      }

      setTimeout(deformGeometry, 1800);
    </script>
  `
};

/**
 * @summary Capture an independent mesh texture and close the caller input after Scene reports that it applied.
 */
export const TextureCapture = {
  render: () => html`
    <nve-scene aria-label="Owned mesh texture" style="min-height: 360px">
      <nve-scene-camera behavior="orbit" distance="4"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-mesh id="textured-mesh"></nve-scene-mesh>
    </nve-scene>
    <script type="module">
      const mesh = document.querySelector('#textured-mesh');
      mesh.geometry = {
        positions: new Float32Array([-1, -1, 0.2, 1, -1, 0.2, -1, 1, 0.2, 1, 1, 0.2]),
        indices: new Uint32Array([0, 1, 2, 1, 3, 2]),
        uvs: new Float32Array([0, 1, 1, 1, 0, 0, 1, 0])
      };

      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 2;
      const context = canvas.getContext('2d');
      context.fillStyle = '#76b900';
      context.fillRect(0, 0, 2, 2);
      context.fillStyle = '#00ffff';
      context.fillRect(0, 0, 1, 1);
      context.fillRect(1, 1, 1, 1);
      const input = await createImageBitmap(canvas);
      const result = await mesh.setTexture(input);
      input.close();
      if (result.status === 'failed') await mesh.setTexture(null);
    </script>
  `
};

/**
 * @summary Adjust the twist of a turbofan blade to compare rotor profiles. Publishing one indexed mesh updates all 18 blades while preserving their orientations.
 */
export const Turbofan = {
  render: () => html`
    <div id="turbofan" nve-layout="column gap:md pad:md">
      <nve-scene aria-label="Turbofan with 18 swept blades" style="height: 420px; background: #0b1624">
        <nve-scene-camera behavior="orbit" distance="3.65" polar-angle="0.34" azimuth="-1.1"></nve-scene-camera>
        <nve-scene-body name="hub">
          <nve-scene-shape type="cylinder" scale="[0.64,0.64,0.22]" color="#65778b"></nve-scene-shape>
          <nve-scene-shape type="cylinder" position="[0,0,0.12]" scale="[0.57,0.57,0.02]" color="#91d535"></nve-scene-shape>
          <nve-scene-shape type="cone" position="[0,0,0.31]" scale="[0.54,0.54,0.36]" color="#a9bace"></nve-scene-shape>
        </nve-scene-body>
        <nve-scene-mesh></nve-scene-mesh>
      </nve-scene>
      <nve-range>
        <label for="blade-twist">Blade twist <output for="blade-twist"></output></label>
        <input id="blade-twist" type="range" min="0" max="50" value="32" />
      </nve-range>
    </div>
    <script type="module">
      import { MarkerBuffer, quaternionFromRpy } from '@nvidia-elements/scene';
      import '@nvidia-elements/core/range/define.js';
      import '@nvidia-elements/scene/body/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/mesh/define.js';

      const fan = document.querySelector('#turbofan');
      const mesh = fan.querySelector('nve-scene-mesh');
      const twist = fan.querySelector('input');
      const blades = Array.from({ length: 18 }, (_, i) => ({ orientation: quaternionFromRpy([0, 0, i * Math.PI / 9]) }));
      mesh.source = new MarkerBuffer({ records: blades });
      // Connect four corners per cross section and cap both ends for views from any angle.
      const sections = 25;
      const positions = new Float32Array(sections * 4 * 3);
      const colors = new Float32Array(sections * 4 * 4);
      const tip = (sections - 1) * 4;
      const indices = [0, 1, 2, 0, 2, 3, tip, tip + 2, tip + 1, tip, tip + 3, tip + 2];
      for (let i = 0; i < sections * 4; i++) {
        const side = i % 4;
        colors.set(side === 0 || side === 3 ? [0.22, 0.32, 0.45, 1] : [0.85, 0.93, 1, 1], i * 4);
        const next = side === 3 ? i - 3 : i + 1;
        if (i < tip) indices.push(i, i + 4, next, next, i + 4, next + 4);
      }
      function shapeBlade() {
        for (let i = 0; i < sections * 4; i++) {
          const span = Math.floor(i / 4) / (sections - 1);
          const pitch = (55 - twist.valueAsNumber * span) * Math.PI / 180;
          const edge = [-1, 1, 1, -1][i % 4] * (0.08 + 0.1 * span);
          const offset = (i % 4 < 2 ? 1 : -1) * (0.014 - 0.007 * span);
          const y = -0.28 * span ** 3 + edge * Math.cos(pitch) - offset * Math.sin(pitch);
          const z = edge * Math.sin(pitch) + offset * Math.cos(pitch);
          positions.set([0.3 + 0.86 * span, y, z], i * 3);
        }
        fan.querySelector('output').value = twist.value + '°';
        if (mesh.geometry) mesh.publishGeometry({ attribute: 'positions' });
      }
      shapeBlade();
      mesh.geometry = { positions, colors, indices: new Uint32Array(indices) };
      await mesh.loadComplete;
      twist.addEventListener('input', shapeBlade);
    </script>
  `
};
