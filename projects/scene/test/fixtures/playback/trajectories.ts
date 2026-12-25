// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LineVertexBuffer, SceneLines } from '@nvidia-elements/scene/bundle.js';
import type { Scene } from '@nvidia-elements/scene/scene';

import { observeSubmissions } from './browser.ts';
import { createScene, getFieldOffset, readCanvas } from './scene-fixture.ts';

export { readRefreshRate } from './browser.ts';

const { stride } = SceneLines.layout;
const positionOffset = getFieldOffset(SceneLines.layout, 'position');
const widthOffset = getFieldOffset(SceneLines.layout, 'width');

type TrajectoryOperation = 'append' | 'edit' | 'replace';

export interface TrajectoryProfile {
  vertices: number;
  operation: TrajectoryOperation;
}

interface VertexRange {
  start: number;
  count: number;
}

export interface TrajectoryEdit extends VertexRange {
  previousCount: number;
  activeCount: number;
  prepMs: number;
  publicationMs: number;
}

interface TrajectoryFixture extends TrajectoryProfile {
  scene: Scene;
  layer: SceneLines;
  source: LineVertexBuffer;
  writeCoordinates: (range: VertexRange, shift: number) => void;
  generation: number;
  lastEdit?: TrajectoryEdit & { shift: number };
}

let fixture: TrajectoryFixture | undefined;

function getFixture(): TrajectoryFixture {
  if (!fixture) throw new Error('Prepare the trajectory workload before sampling.');
  return fixture;
}

export function teardown(): void {
  fixture?.scene.remove();
  fixture = undefined;
}

function validateProfile({ vertices, operation }: TrajectoryProfile, warmup: number, updates: number): void {
  if (!['append', 'edit', 'replace'].includes(operation)) {
    throw new Error(`Unknown trajectory operation ${operation}.`);
  }
  if (!Number.isInteger(vertices) || vertices < 12 || !Number.isInteger(warmup) || warmup < 0) {
    throw new RangeError('Expected a trajectory with at least 12 vertices and a nonnegative warmup count.');
  }
  if (!Number.isInteger(updates) || updates < 1 || (operation === 'append' && vertices - warmup < 2)) {
    throw new RangeError('Invalid trajectory update count or active count after warmup.');
  }
}

export async function prepare(profile: TrajectoryProfile, warmup: number, updates: number) {
  validateProfile(profile, warmup, updates);
  const { vertices, operation } = profile;
  teardown();
  const source = new LineVertexBuffer({ capacity: vertices + updates });
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scene = createScene('Scene trajectory updates');
  const camera = document.createElement('nve-scene-camera');
  const layer = document.createElement('nve-scene-lines');
  const activeCount = operation === 'append' ? vertices - warmup : vertices;
  const writeCoordinates = createCoordinateWriter(view, vertices);
  writeCoordinates({ start: 0, count: activeCount }, 0);
  source.setCount(activeCount);
  layer.source = source;
  layer.widthUnit = 'pixel';
  camera.behavior = 'top';
  camera.target = [0, 0, 0];
  camera.heading = Math.PI / 2;
  camera.altitude = 20;
  camera.frustumHeight = 72;
  scene.append(camera, layer);
  const submitted = afterSubmission(scene);
  document.body.append(scene);
  try {
    await scene.ready;
    await submitted;
    readCanvas(scene);
    fixture = { scene, layer, source, writeCoordinates, vertices, operation, generation: 0 };
    return { stride, capacity: source.capacity };
  } catch (error) {
    scene.remove();
    throw error;
  }
}

function afterSubmission(scene: Scene): Promise<void> {
  return new Promise(resolve => observeSubmissions(scene, resolve, { once: true }));
}

function pathX(index: number, vertices: number): number {
  if (index >= vertices - 10) return index - vertices;
  return index === 0 ? -55 : -50 + ((index - 1) * 39) / (vertices - 11);
}

function createCoordinateWriter(view: DataView, vertices: number) {
  return ({ start, count }: VertexRange, shift: number): void => {
    for (let index = start; index < start + count; index += 1) {
      const worldX = pathX(index, vertices);
      const worldY = index > 1 && index < vertices - 10 ? 2 * Math.sin(worldX) : 0;
      const offset = index * stride + positionOffset;
      view.setFloat32(offset, worldX, true);
      view.setFloat32(offset + 4, worldY + shift, true);
      view.setFloat32(index * stride + widthOffset, 3, true);
    }
  };
}

function rangeFor(operation: TrajectoryOperation, count: number): VertexRange {
  if (operation === 'append') return { start: count, count: 1 };
  if (operation === 'edit') return { start: count - 9, count: 8 };
  return { start: 0, count };
}

export async function sample(updates: number): Promise<TrajectoryEdit[]> {
  const current = getFixture();
  const { scene, layer, source, writeCoordinates, operation } = current;
  const append = operation === 'append';
  if (!Number.isInteger(updates) || updates < 0 || (append && source.count + updates > source.capacity)) {
    throw new RangeError('Trajectory sample exceeds the available update count.');
  }
  const edits: TrajectoryEdit[] = [];
  for (let index = 0; index < updates; index += 1) {
    const previousCount = source.count;
    const range = rangeFor(operation, previousCount);
    const alternate = ++current.generation % 2 ? 3 : -3;
    const shift = append ? 0 : alternate;
    const submitted = afterSubmission(scene);
    const started = performance.now();
    writeCoordinates(range, shift);
    if (append) source.setCount(previousCount + 1);
    const publishing = performance.now();
    layer.publish(range);
    const publicationMs = performance.now() - publishing;
    await submitted;
    const edit = { ...range, previousCount, activeCount: source.count, prepMs: publishing - started, publicationMs };
    current.lastEdit = { ...edit, shift };
    edits.push(edit);
  }
  return edits;
}

export async function checkOutput(): Promise<void> {
  const { scene, layer, vertices, operation, lastEdit } = getFixture();
  if (!lastEdit) throw new Error('Publish a trajectory edit before checking output.');
  const { start, count, activeCount, shift } = lastEdit;
  const end = start + count;
  const append = operation === 'append';
  const probes = operation === 'edit' ? [0, start - 1, end - 1] : [append ? start - 2 : 0, activeCount - 2];
  const edited = (index: number) => index >= start && index < end;
  for (const index of probes) {
    const worldY = ((Number(edited(index)) + Number(edited(index + 1))) * shift) / 2;
    await checkSegment(index, worldY);
  }
  if (append && (await pickSegment(activeCount - 1, 0))) throw new Error('Found a segment past the active trajectory.');

  async function checkSegment(index: number, worldY: number): Promise<void> {
    const hit = await pickSegment(index, worldY);
    if (hit?.layer !== layer || hit.target.kind !== 'segment' || hit.target.index !== index) {
      throw new Error(`Expected trajectory segment ${index} after ${operation}.`);
    }
    if (worldY && (await pickSegment(index, -worldY))) throw new Error(`Found stale trajectory segment ${index}.`);
  }

  function pickSegment(index: number, worldY: number) {
    const worldX = (pathX(index, vertices) + pathX(index + 1, vertices)) / 2;
    const point = scene.getClientPoint([worldX, worldY, 0]);
    if (point?.visibility !== 'visible') {
      throw new Error(`Trajectory segment ${index} is outside the submitted view after ${operation}.`);
    }
    return scene.pick(point.clientX, point.clientY);
  }
}
