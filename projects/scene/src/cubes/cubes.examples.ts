// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/select/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/gridlines/define.js';

export default {
  title: 'Elements/Scene/Cubes',
  component: 'nve-scene-cubes'
};

/**
 * @summary Cube instances compare three uniform scales and CMY instance colors. Use this pattern to distinguish categories while communicating relative extents in scene data.
 */
export const Default = {
  render: () => html`
    <nve-scene aria-label="cubes scene">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-cubes
        source='[{"position":[-2.5,0,0.375],"size":[0.75,0.75,0.75],"color":"cyan"},{"position":[0,0,0.5],"size":[1,1,1],"color":"magenta"},{"position":[2.5,0,0.75],"size":[1.5,1.5,1.5],"color":"yellow"}]'>
      </nve-scene-cubes>
    </nve-scene>
  `
};

/**
 * @summary Two cubes share the same source color. Use lit shading for surface orientation and unlit shading for category colors.
 */
export const Shading = {
  render: () => html`
    <nve-scene aria-label="Lit cube on the left and unlit cube on the right">
      <nve-scene-camera behavior="orbit" target="[0,0,0.5]" distance="5" polar-angle="1.1" azimuth="-1.2"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-cubes shading="lit" source='[{"position":[-1,0,0.5],"color":"#76b900"}]'></nve-scene-cubes>
      <nve-scene-cubes shading="unlit" source='[{"position":[1,0,0.5],"color":"#76b900"}]'></nve-scene-cubes>
    </nve-scene>
  `
};

/**
 * @summary Cube instances supplied by a packed buffer reproduce the declarative scene. Use a CubeBuffer for large or frequently updated instance sets.
 */
export const BufferSource = {
  render: () => html`
    <nve-scene aria-label="buffered cubes scene">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-cubes id="buffered-cubes"></nve-scene-cubes>
    </nve-scene>
    <script type="module">
      import { CubeBuffer } from '@nvidia-elements/scene/cubes';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/cubes/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';
      import '@nvidia-elements/scene/scene/define.js';

      const cubes = new CubeBuffer({ capacity: 3 });
      cubes.add({ position: [-2.5, 0, 0.375], size: [0.75, 0.75, 0.75], color: 'cyan' });
      cubes.add({ position: [0, 0, 0.5], size: [1, 1, 1], color: 'magenta' });
      cubes.add({ position: [2.5, 0, 0.75], size: [1.5, 1.5, 1.5], color: 'yellow' });
      document.querySelector('#buffered-cubes').source = cubes;
    </script>
  `
};

/**
 * @summary Overlapping translucent boxes use independent face and outline colors for readable volume boundaries. Use static source records and streamed records together when perception results mix authored and live regions.
 */
export const Volumes = {
  render: () => html`
    <nve-scene aria-label="overlapping perception volumes">
      <nve-scene-camera behavior="orbit" target="[0,0,0]" distance="7" polar-angle="1.25" azimuth="-0.55"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-cubes
        source='[{"position":[-0.65,0,0.8],"size":[2.5,1.7,1.6],"color":"rgba(0,255,255,0.24)","outlineColor":"rgba(0,255,255,0.95)"},{"position":[0.55,0.2,0.65],"size":[2.2,2.1,1.3],"color":"rgba(255,0,255,0.22)","outlineColor":"rgba(255,0,255,0.95)"}]'>
      </nve-scene-cubes>
      <nve-scene-cubes id="streamed-volumes"></nve-scene-cubes>
    </nve-scene>
    <script type="module">
      import { CubeBuffer } from '@nvidia-elements/scene/cubes';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/cubes/define.js';
      import '@nvidia-elements/scene/gridlines/define.js';

      const cubes = new CubeBuffer({ capacity: 1 });
      cubes.set(0, {
        position: [0, -0.75, 0.55],
        size: [1.5, 2.3, 1.1],
        color: 'rgb(255 255 0 / 20%)',
        outlineColor: 'rgb(255 255 0 / 95%)'
      });
      document.querySelector('#streamed-volumes').source = cubes;
    </script>
  `
};

/**
 * @summary A fixed-capacity sensor grid maps values through the Virdis scale while reusing one cube buffer and committing only each incoming row. Use this pattern for frequent scalar telemetry updates when scene topology stays stable.
 */
export const Streaming = {
  render: () => html`
    <nve-scene aria-label="streaming cubes">
      <nve-scene-camera behavior="orbit"></nve-scene-camera>
      <nve-scene-gridlines></nve-scene-gridlines>
      <nve-scene-cubes id="streamed-cubes"></nve-scene-cubes>
    </nve-scene>
    <script type="module">
      import { getThemeTokens } from '@nvidia-elements/core';
      import { CubeBuffer } from '@nvidia-elements/scene/cubes';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/cubes/define.js';

      const cubeLayer = document.querySelector('#streamed-cubes');
      const columns = 12;
      const rows = 8;
      const cubes = new CubeBuffer({ capacity: columns * rows });
      const cubeHandles = Array.from({ length: cubes.capacity }, () => cubes.add());
      const tokens = getThemeTokens();
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorContext = colorCanvas.getContext('2d', { willReadFrequently: true });
      if (!colorContext) throw new Error('A 2D canvas context is required to resolve visualization colors.');

      const resolveColor = stop => {
        const token = '--nve-sys-visualization-sequential-diverging-virdis-' + stop;
        const value = tokens[token];
        if (!value) throw new Error('Missing visualization token: ' + token);
        colorContext.fillStyle = value;
        colorContext.fillRect(0, 0, 1, 1);
        const color = colorContext.getImageData(0, 0, 1, 1).data;
        return [color[0] / 255, color[1] / 255, color[2] / 255];
      };

      const palette = [1300, 1000, 700, 500, 300].map(resolveColor);
      const colorAt = sample => {
        const position = sample * (palette.length - 1);
        const startIndex = Math.min(Math.floor(position), palette.length - 2);
        const mix = position - startIndex;
        const start = palette[startIndex];
        const end = palette[startIndex + 1];
        return [start[0] + (end[0] - start[0]) * mix, start[1] + (end[1] - start[1]) * mix, start[2] + (end[2] - start[2]) * mix, 1];
      };

      const writeRow = (row, time) => {
        for (let column = 0; column < columns; column += 1) {
          const sample = (Math.sin(time * 0.002 + column * 0.55 + row * 0.8) + 1) / 2;
          const height = 0.12 + sample * 1.1;
          const cube = cubeHandles[row * columns + column];
          cube.position.set((column - (columns - 1) / 2) * 0.45, (row - (rows - 1) / 2) * 0.45, height / 2);
          cube.size.set(0.36, 0.36, height);
          cube.color = colorAt(sample);
        }
      };

      for (let row = 0; row < rows; row += 1) writeRow(row, 0);
      cubeLayer.source = cubes;

      let nextRow = 0;
      const streamRow = time => {
        writeRow(nextRow, time);
        cubeLayer.publish({ start: nextRow * columns, count: columns });
        nextRow = (nextRow + 1) % rows;
        requestAnimationFrame(streamRow);
      };
      requestAnimationFrame(streamRow);
    </script>
  `
};

/**
 * @summary Selectable loads of animated cubes use a Virdis lookup table while sharing one layer and reusable buffer. Use streaming when one DOM element per instance would dominate the work.
 */
export const Performance = {
  render: () => html`
    <section nve-layout="column gap:sm" style="position: relative;">
      <nve-scene aria-label="performance scene">
        <nve-scene-camera behavior="orbit" target="[0,0,0.4]" distance="6.7" polar-angle="1.33" azimuth="-0.5"></nve-scene-camera>
        <nve-scene-cubes id="performance-cubes"></nve-scene-cubes>
      </nve-scene>
      <nve-select layout="horizontal-inline" fit-content style="position: absolute; top: 12px; left: 12px;">
        <label for="performance-count">Cube count</label>
        <select id="performance-count">
          <option value="100">100</option>
          <option value="1000">1,000</option>
          <option value="10000">10,000</option>
          <option value="100000" selected>100,000</option>
          <option value="250000">250,000</option>
          <option value="500000">500,000</option>
          <option value="1000000">1,000,000</option>
        </select>
      </nve-select>
    </section>
    <script type="module">
      import { getThemeTokens } from '@nvidia-elements/core';
      import { MARKER } from '@nvidia-elements/scene';
      import { CubeBuffer } from '@nvidia-elements/scene/cubes';
      import '@nvidia-elements/core/select/define.js';
      import '@nvidia-elements/scene/scene/define.js';
      import '@nvidia-elements/scene/camera/define.js';
      import '@nvidia-elements/scene/cubes/define.js';

      const cubeLayer = document.querySelector('#performance-cubes');
      const countSelect = document.querySelector('#performance-count');
      const positionOffset = MARKER.fields.position.offset;
      const scaleOffset = MARKER.fields.scale.offset;
      const colorOffset = MARKER.fields.color.offset;
      const tokens = getThemeTokens();
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorContext = colorCanvas.getContext('2d', { willReadFrequently: true });
      if (!colorContext) throw new Error('A 2D canvas context is required to resolve visualization colors.');

      const resolveColor = stop => {
        const token = '--nve-sys-visualization-sequential-diverging-virdis-' + stop;
        const value = tokens[token];
        if (!value) throw new Error('Missing visualization token: ' + token);
        colorContext.fillStyle = value;
        colorContext.fillRect(0, 0, 1, 1);
        const color = colorContext.getImageData(0, 0, 1, 1).data;
        return [color[0] / 255, color[1] / 255, color[2] / 255];
      };

      const palette = [1300, 1000, 700, 500, 300].map(resolveColor);
      const colorAt = sample => {
        const position = sample * (palette.length - 1);
        const startIndex = Math.min(Math.floor(position), palette.length - 2);
        const mix = position - startIndex;
        const start = palette[startIndex];
        const end = palette[startIndex + 1];
        return [start[0] + (end[0] - start[0]) * mix, start[1] + (end[1] - start[1]) * mix, start[2] + (end[2] - start[2]) * mix, 1];
      };
      const packedColors = Uint32Array.from({ length: 256 }, (_, index) => {
        const color = colorAt(index / 255);
        return Math.round(color[0] * 255) | (Math.round(color[1] * 255) << 8) | (Math.round(color[2] * 255) << 16) | (255 << 24);
      });
      let columns;
      let rows;
      let spacing;
      let width;
      let instanceCount;
      let cubes;
      let records;
      let view;

      const sampleInstance = (column, row, time) => (Math.sin(time * 0.003 + column * 0.16) + Math.cos(time * 0.002 + row * 0.19) + 2) / 4;

      const initializeInstance = index => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const sample = sampleInstance(column, row, 0);
        const height = 0.04 + sample * 0.45;
        const recordOffset = index * MARKER.stride;
        view.setFloat32(recordOffset + positionOffset, (column - (columns - 1) / 2) * spacing, true);
        view.setFloat32(recordOffset + positionOffset + 4, (row - (rows - 1) / 2) * spacing, true);
        view.setFloat32(recordOffset + positionOffset + 8, height / 2, true);
        view.setFloat32(recordOffset + scaleOffset, width, true);
        view.setFloat32(recordOffset + scaleOffset + 4, width, true);
        view.setFloat32(recordOffset + scaleOffset + 8, height, true);
        view.setUint32(recordOffset + colorOffset, packedColors[Math.round(sample * 255)], true);
      };

      const updateInstance = (index, time) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const sample = sampleInstance(column, row, time);
        const height = 0.04 + sample * 0.45;
        const recordOffset = index * MARKER.stride;

        // Update only the fields that change; the initial orientation and XY values remain in place.
        view.setFloat32(recordOffset + positionOffset + 8, height / 2, true);
        view.setFloat32(recordOffset + scaleOffset + 8, height, true);
        view.setUint32(recordOffset + colorOffset, packedColors[Math.round(sample * 255)], true);
      };

      const setInstanceCount = count => {
        columns = Math.ceil(Math.sqrt(count));
        rows = Math.ceil(count / columns);
        instanceCount = count;
        spacing = 5.5 / columns;
        width = spacing * 0.8;
        cubes = new CubeBuffer({ capacity: instanceCount });
        records = cubes.mutableBytes;
        view = new DataView(records.buffer);

        for (let index = 0; index < instanceCount; index += 1) initializeInstance(index);
        cubes.setCount(instanceCount);
        cubeLayer.source = cubes;
      };

      countSelect.addEventListener('change', () => setInstanceCount(Number(countSelect.value)));

      setInstanceCount(Number(countSelect.value));

      const animate = time => {
        for (let index = 0; index < instanceCount; index += 1) updateInstance(index, time);
        cubeLayer.publish({ start: 0, count: instanceCount });
        requestAnimationFrame(animate);
      };
      requestAnimationFrame(animate);
    </script>
  `
};
