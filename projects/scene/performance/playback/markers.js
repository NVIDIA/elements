// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ArrowBuffer } from '../../dist/bundles/index.js';
import { boxCount } from './box-patterns.js';

const probeX = -35;
const probeZ = 12;
const probeOffset = 1.2;
const move = 5;
const red = 0xff0000ff;
const green = 0xff00ff00;
const initialColor = '#0000ff';

export function createMarkerFixture(layer, indices, edit) {
  const arrows = layer.localName === 'nve-scene-arrows';
  const dirty = new Set(indices);
  const unchanged = Array.from({ length: boxCount }, (_, index) => index).find(index => !dirty.has(index));
  const probes = new Map(
    [indices[0], indices.at(-1), unchanged].map((index, slot) => [
      index,
      { index, featureId: boxCount + slot + 1, y: -8 - 6 * slot, dirty: dirty.has(index) }
    ])
  );
  const source = createSource(layer, arrows, probes, edit);
  return {
    label: arrows ? 'Scene arrow updates' : 'Scene repeated mesh updates',
    source,
    edit: createEditor(layer.constructor.layout, source, indices, edit, arrows),
    captureOutput: edit === 'color' ? scene => readProbeColors(scene, probes) : undefined,
    checkOutput: (scene, layer, generation, colors) => checkOutput(scene, layer, edit, probes, generation, colors)
  };
}

function createSource(layer, arrows, probes, edit) {
  const records = Array.from({ length: boxCount }, (_, index) => {
    const probe = probes.get(index);
    const turn = edit === 'orientation' && (!probe || probe.dirty);
    const position = probe
      ? [probeX, probe.y, probeZ]
      : [((index % 125) - 62) * 0.91, 6 + Math.floor(index / 125) * 0.29, probeZ];
    const color = probe ? initialColor : '#be8e64';
    const size = probe ? 1 : 0.28;
    const common = { color, featureId: probe?.featureId };
    return arrows
      ? { ...common, origin: position, vector: turn ? [0, 2 * size, 0] : [2 * size, 0, 0], shaftDiameter: 0.65 * size }
      : {
          ...common,
          position,
          scale: [size, size, size],
          orientation: turn ? [0, 0, Math.SQRT1_2, Math.SQRT1_2] : undefined
        };
  });
  if (arrows) return new ArrowBuffer({ records });
  layer.geometry = {
    positions: new Float32Array([0, -0.4, 0, 2, -0.4, 0, 2, 0.4, 0, 0, 0.4, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2])
  };
  // The public source attribute creates a MarkerBuffer even in saved bundles.
  const input = document.createElement(layer.localName);
  input.setAttribute('source', JSON.stringify(records));
  return input.source;
}

function createEditor({ fields, stride }, source, indices, edit, arrows) {
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offsets = indices.map(index => index * stride + fields[edit].offset);
  if (edit === 'position') {
    const entries = offsets.map(offset => [offset, view.getFloat32(offset, true)]);
    return generation => {
      for (const [offset, x] of entries) view.setFloat32(offset, x + (1 + (generation % 2)) * move, true);
    };
  }
  if (edit === 'orientation') return createOrientationEditor(view, offsets, arrows);
  return generation => {
    const color = generation % 2 ? green : red;
    for (const offset of offsets) view.setUint32(offset, color, true);
  };
}

function createOrientationEditor(view, offsets, arrows) {
  // Keep lengths and scales fixed. Arrows turn from +X to -X via the packed quaternion.
  const positive = arrows ? [0, Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 0, 1];
  const negative = arrows ? [0, -Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 1, 0];
  return generation => {
    const quaternion = generation % 2 ? negative : positive;
    for (const offset of offsets) {
      for (let component = 0; component < 4; component += 1) {
        view.setFloat32(offset + component * 4, quaternion[component], true);
      }
    }
  };
}

async function checkOutput(scene, layer, edit, probes, generation, colors) {
  const alternate = generation % 2 === 1;
  if (edit === 'color') checkProbeColors(probes, alternate, colors);
  for (const { index, featureId, y, dirty } of probes.values()) {
    const positions = getProbePositions(edit, dirty, alternate);
    const hit = await pickAt(scene, positions.current, y);
    if (
      hit?.layer !== layer ||
      hit.featureId !== featureId ||
      hit.target.kind !== 'instance' ||
      hit.target.index !== index
    ) {
      throw new Error(`Expected ${layer.localName} instance ${index} at the submitted position and heading.`);
    }
    if (positions.stale !== undefined && (await pickAt(scene, positions.stale, y))) {
      throw new Error(`Stale ${layer.localName} geometry is visible at instance ${index}.`);
    }
  }
}

function getProbePositions(edit, dirty, alternate) {
  const initial = probeX + probeOffset;
  if (edit === 'color' || !dirty) return { current: initial };
  const first = edit === 'orientation' ? initial : initial + move;
  const second = edit === 'orientation' ? probeX - probeOffset : first + move;
  return alternate ? { current: second, stale: first } : { current: first, stale: second };
}

function project(scene, x, y) {
  const point = scene.getClientPoint([x, y, probeZ]);
  if (point?.visibility !== 'visible') throw new Error('A marker probe is outside the submitted view.');
  return point;
}

function pickAt(scene, x, y) {
  const { clientX, clientY } = project(scene, x, y);
  return scene.pick(clientX, clientY);
}

async function readProbeColors(scene, probes) {
  const canvas = scene.shadowRoot.querySelector('canvas');
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const bitmap = await createImageBitmap(canvas);
  try {
    return [...probes.values()].map(({ y }) => {
      const { clientX, clientY } = project(scene, probeX + probeOffset, y);
      context.clearRect(0, 0, 1, 1);
      context.drawImage(bitmap, Math.round(clientX), Math.round(clientY), 1, 1, 0, 0, 1, 1);
      return Array.from(context.getImageData(0, 0, 1, 1).data);
    });
  } finally {
    bitmap.close();
  }
}

function checkProbeColors(probes, alternate, colors) {
  if (!colors) throw new Error('Missing pixels from the final marker submission.');
  let slot = 0;
  for (const { index, dirty } of probes.values()) {
    const [r, g, b] = colors[slot++];
    const difference = dirty ? (alternate ? g - Math.max(r, b) : r - Math.max(g, b)) : b - Math.max(r, g);
    if (difference < 40) throw new Error(`Unexpected submitted color at marker instance ${index} (${r}, ${g}, ${b}).`);
  }
}
