// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ArrowBuffer, SceneArrows, SceneMesh, type ArrowInit, type Scene } from '@nvidia-elements/scene/bundle.js';
import type { LayoutDescriptor, MarkerInit, Quaternion, Vec3 } from '@nvidia-elements/scene';

import { boxCount } from './box-patterns.ts';
import { getFieldOffset, probeBatchPublication, readCanvas } from './scene-fixture.ts';

const probeX = -35;
const probeZ = 12;
const probeOffset = 1.2;
const move = 5;
const packedRed = 0xff0000ff;
const packedGreen = 0xff00ff00;
const initialColor = '#0000ff';

export interface MarkerProfile {
  tag: 'nve-scene-arrows' | 'nve-scene-mesh';
  edit: 'position' | 'orientation' | 'color';
}

interface MarkerProbe {
  index: number;
  featureId: number;
  centerY: number;
  dirty: boolean;
}

interface MarkerRecord {
  position: Vec3;
  color: string;
  size: number;
  turn: boolean;
  featureId?: number;
}

type MarkerLayer = SceneArrows | SceneMesh;
type MarkerEdit = MarkerProfile['edit'];
type ProbeColors = Vec3[];

const supportsBatch = new Map<MarkerProfile['tag'], boolean>();

export function createMarkerFixture(indices: number[], { tag, edit }: MarkerProfile) {
  if (!['nve-scene-arrows', 'nve-scene-mesh'].includes(tag)) throw new Error(`Unknown marker layer ${tag}.`);
  if (!['position', 'orientation', 'color'].includes(edit)) throw new Error(`Unknown marker edit ${edit}.`);
  const arrows = tag === 'nve-scene-arrows';
  const dirty = new Set(indices);
  const unchanged = Array.from({ length: boxCount }, (_, index) => index).find(index => !dirty.has(index));
  const first = indices[0];
  const last = indices.at(-1);
  if (first === undefined || last === undefined || unchanged === undefined) {
    throw new Error('Marker edits require changed and unchanged records.');
  }
  const probes = new Map<number, MarkerProbe>(
    [first, last, unchanged].map((index, slot) => [
      index,
      { index, featureId: boxCount + slot + 1, centerY: -8 - 6 * slot, dirty: dirty.has(index) }
    ])
  );
  const records = createRecords(probes, edit);
  const {
    layer,
    source,
    layout,
    supportsBatch: batched
  } = arrows ? createArrowLayer(records) : createMeshLayer(records);
  return {
    label: arrows ? 'Scene arrow updates' : 'Scene repeated mesh updates',
    layer,
    stride: layout.stride,
    supportsBatch: batched,
    edit: createEditor({ layout, source, indices, edit, arrows }),
    captureOutput: edit === 'color' ? (scene: Scene) => readProbeColors(scene, probes) : undefined,
    checkOutput: (scene: Scene, generation: number, colors: ProbeColors | undefined) =>
      checkOutput({ scene, layer, edit, probes }, generation, colors)
  };
}

function createRecords(probes: Map<number, MarkerProbe>, edit: MarkerEdit): MarkerRecord[] {
  return Array.from({ length: boxCount }, (_, index) => {
    const probe = probes.get(index);
    return {
      position: probe
        ? [probeX, probe.centerY, probeZ]
        : [((index % 125) - 62) * 0.91, 6 + Math.floor(index / 125) * 0.29, probeZ],
      color: probe ? initialColor : '#be8e64',
      size: probe ? 1 : 0.28,
      turn: edit === 'orientation' && (!probe || probe.dirty),
      featureId: probe?.featureId
    };
  });
}

function createArrowLayer(records: MarkerRecord[]) {
  const entries = records.map(({ position, color, size, turn, featureId }): ArrowInit => ({
    color,
    featureId,
    origin: position,
    vector: turn ? [0, 2 * size, 0] : [2 * size, 0, 0],
    shaftDiameter: 0.65 * size
  }));
  const layer = document.createElement('nve-scene-arrows');
  const source = new ArrowBuffer({ records: entries });
  layer.source = source;
  let batched = supportsBatch.get('nve-scene-arrows');
  if (batched === undefined) {
    const sample = document.createElement('nve-scene-arrows');
    sample.source = source;
    batched = probeBatchPublication(sample);
    supportsBatch.set('nve-scene-arrows', batched);
  }
  return { layer, source, layout: SceneArrows.layout, supportsBatch: batched };
}

function createMeshLayer(records: MarkerRecord[]) {
  const entries = records.map(({ position, color, size, turn, featureId }): MarkerInit => ({
    color,
    featureId,
    position,
    scale: [size, size, size],
    orientation: turn ? [0, 0, Math.SQRT1_2, Math.SQRT1_2] : undefined
  }));
  const layer = document.createElement('nve-scene-mesh');
  layer.geometry = {
    positions: new Float32Array([0, -0.4, 0, 2, -0.4, 0, 2, 0.4, 0, 0, 0.4, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2])
  };
  // The public source attribute creates a MarkerBuffer even in saved bundles.
  const input = document.createElement('nve-scene-mesh');
  input.setAttribute('source', JSON.stringify(entries));
  const source = input.source;
  if (!source || !('mutableBytes' in source)) throw new Error('Expected packed mesh instance records.');
  layer.source = source;
  let batched = supportsBatch.get('nve-scene-mesh');
  if (batched === undefined) {
    const sample = document.createElement('nve-scene-mesh');
    sample.source = source;
    batched = probeBatchPublication(sample);
    supportsBatch.set('nve-scene-mesh', batched);
  }
  return { layer, source, layout: SceneMesh.layout, supportsBatch: batched };
}

function createEditor({
  layout,
  source,
  indices,
  edit,
  arrows
}: {
  layout: LayoutDescriptor;
  source: { mutableBytes: Uint8Array };
  indices: number[];
  edit: MarkerEdit;
  arrows: boolean;
}): (generation: number) => void {
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fieldOffset = getFieldOffset(layout, edit);
  const offsets = indices.map(index => index * layout.stride + fieldOffset);
  if (edit === 'position') {
    const entries = offsets.map(offset => [offset, view.getFloat32(offset, true)] as const);
    return generation => {
      for (const [offset, startX] of entries) view.setFloat32(offset, startX + (1 + (generation % 2)) * move, true);
    };
  }
  if (edit === 'orientation') return createOrientationEditor(view, offsets, arrows);
  return generation => {
    const color = generation % 2 ? packedGreen : packedRed;
    for (const offset of offsets) view.setUint32(offset, color, true);
  };
}

function createOrientationEditor(view: DataView, offsets: number[], arrows: boolean): (generation: number) => void {
  // Keep lengths and scales fixed. Arrows turn from +X to -X via the packed quaternion.
  const positive: Quaternion = arrows ? [0, Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 0, 1];
  const negative: Quaternion = arrows ? [0, -Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 1, 0];
  return generation => {
    const quaternion = generation % 2 ? negative : positive;
    for (const offset of offsets) {
      for (let component = 0; component < 4; component += 1) {
        view.setFloat32(offset + component * 4, quaternion[component as 0 | 1 | 2 | 3], true);
      }
    }
  };
}

async function checkOutput(
  {
    scene,
    layer,
    edit,
    probes
  }: { scene: Scene; layer: MarkerLayer; edit: MarkerEdit; probes: Map<number, MarkerProbe> },
  generation: number,
  colors: ProbeColors | undefined
): Promise<void> {
  const alternate = generation % 2 === 1;
  if (edit === 'color') checkProbeColors(probes, alternate, colors);
  for (const { index, featureId, centerY, dirty } of probes.values()) {
    const positions = getProbePositions(edit, dirty, alternate);
    const hit = await pickAt(scene, positions.current, centerY);
    if (
      hit?.layer !== layer ||
      hit.featureId !== featureId ||
      hit.target.kind !== 'instance' ||
      hit.target.index !== index
    ) {
      throw new Error(`Expected ${layer.localName} instance ${index} at the submitted position and heading.`);
    }
    if (positions.stale !== undefined && (await pickAt(scene, positions.stale, centerY))) {
      throw new Error(`Stale ${layer.localName} geometry is visible at instance ${index}.`);
    }
  }
}

function getProbePositions(edit: MarkerEdit, dirty: boolean, alternate: boolean) {
  const initial = probeX + probeOffset;
  if (edit === 'color' || !dirty) return { current: initial };
  const first = edit === 'orientation' ? initial : initial + move;
  const second = edit === 'orientation' ? probeX - probeOffset : first + move;
  return alternate ? { current: second, stale: first } : { current: first, stale: second };
}

function project(scene: Scene, worldX: number, worldY: number) {
  const point = scene.getClientPoint([worldX, worldY, probeZ]);
  if (point?.visibility !== 'visible') throw new Error('A marker probe is outside the submitted view.');
  return point;
}

function pickAt(scene: Scene, worldX: number, worldY: number) {
  const { clientX, clientY } = project(scene, worldX, worldY);
  return scene.pick(clientX, clientY);
}

async function readProbeColors(scene: Scene, probes: Map<number, MarkerProbe>): Promise<ProbeColors> {
  const canvas = readCanvas(scene);
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not read the marker probe pixels.');
  const bitmap = await createImageBitmap(canvas);
  try {
    return [...probes.values()].map(({ centerY }) => {
      const { clientX, clientY } = project(scene, probeX + probeOffset, centerY);
      context.clearRect(0, 0, 1, 1);
      context.drawImage(bitmap, Math.round(clientX), Math.round(clientY), 1, 1, 0, 0, 1, 1);
      const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
      return [red, green, blue];
    });
  } finally {
    bitmap.close();
  }
}

function checkProbeColors(probes: Map<number, MarkerProbe>, alternate: boolean, colors: ProbeColors | undefined): void {
  if (!colors) throw new Error('Missing pixels from the final marker submission.');
  let slot = 0;
  for (const { index, dirty } of probes.values()) {
    const rgb = colors[slot++];
    if (!rgb) throw new Error(`Missing pixels for marker instance ${index}.`);
    const [red, green, blue] = rgb;
    const difference = dirty
      ? alternate
        ? green - Math.max(red, blue)
        : red - Math.max(green, blue)
      : blue - Math.max(red, green);
    if (difference < 40) throw new Error(`Unexpected submitted color at marker instance ${index} (${rgb.join(', ')}).`);
  }
}
