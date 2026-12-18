// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LineVertexBuffer, SceneLines } from '../../dist/bundles/index.js';
import { readRefreshRate, submissionEvent } from './browser.js';

const { fields, stride } = SceneLines.layout;
let fixture;

globalThis.__webgpuTestWorkload = { ready: Promise.resolve(), prepare, sample, checkOutput, readRefreshRate };

async function prepare({ vertices, operation }, warmup, updates) {
  fixture?.scene.remove();
  const source = new LineVertexBuffer({ capacity: vertices + updates });
  const bytes = source.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scene = document.createElement('nve-scene');
  const camera = document.createElement('nve-scene-camera');
  const layer = document.createElement('nve-scene-lines');
  const activeCount = operation === 'append' ? vertices - warmup : vertices;
  writeCoordinates(view, vertices, { start: 0, count: activeCount }, 0);
  source.setCount(activeCount);
  layer.source = source;
  layer.widthUnit = 'pixel';
  camera.behavior = 'top';
  camera.target = [0, 0, 0];
  camera.heading = Math.PI / 2;
  camera.altitude = 20;
  camera.frustumHeight = 72;
  scene.addEventListener('nve-scene-error', ({ detail }) => console.error(`[${detail.code}] ${detail.message}`));
  scene.setAttribute('aria-label', 'Scene trajectory updates');
  scene.append(camera, layer);
  const submitted = afterSubmission(scene);
  document.body.append(scene);
  await scene.ready;
  await submitted;
  const canvas = scene.shadowRoot.querySelector('canvas');
  if (canvas.width !== 1280 || canvas.height !== 720 || devicePixelRatio !== 1) {
    throw new Error('Trajectory updates require 1280 × 720 at DPR 1.');
  }
  fixture = { scene, layer, source, view, vertices, operation, generation: 0, lastEdit: undefined };
  return { stride, capacity: source.capacity };
}

function afterSubmission(scene) {
  return new Promise(resolve => scene.addEventListener(submissionEvent, resolve, { once: true }));
}

function pathX(index, vertices) {
  if (index >= vertices - 10) return index - vertices;
  return index === 0 ? -55 : -50 + ((index - 1) * 39) / (vertices - 11);
}

function writeCoordinates(view, vertices, { start, count }, shift) {
  for (let index = start; index < start + count; index += 1) {
    const x = pathX(index, vertices);
    const y = index > 1 && index < vertices - 10 ? 2 * Math.sin(x) : 0;
    const offset = index * stride + fields.position.offset;
    view.setFloat32(offset, x, true);
    view.setFloat32(offset + 4, y + shift, true);
    view.setFloat32(index * stride + fields.width.offset, 3, true);
  }
}

function rangeFor(operation, count) {
  if (operation === 'append') return { start: count, count: 1 };
  if (operation === 'edit') return { start: count - 9, count: 8 };
  return { start: 0, count };
}

async function sample(updates) {
  const { scene, layer, source, view, vertices, operation } = fixture;
  const append = operation === 'append';
  const edits = [];
  for (let index = 0; index < updates; index += 1) {
    const previousCount = source.count;
    const range = rangeFor(operation, previousCount);
    const alternate = ++fixture.generation % 2 ? 3 : -3;
    const shift = append ? 0 : alternate;
    const submitted = afterSubmission(scene);
    const started = performance.now();
    writeCoordinates(view, vertices, range, shift);
    if (append) source.setCount(previousCount + 1);
    const publishing = performance.now();
    layer.publish(range);
    const publicationMs = performance.now() - publishing;
    await submitted;
    const edit = { ...range, previousCount, activeCount: source.count, prepMs: publishing - started, publicationMs };
    fixture.lastEdit = { ...edit, shift };
    edits.push(edit);
  }
  return edits;
}

async function checkOutput() {
  const { scene, layer, vertices, operation, lastEdit } = fixture;
  const { start, count, activeCount, shift } = lastEdit;
  const end = start + count;
  const append = operation === 'append';
  const probes = operation === 'edit' ? [0, start - 1, end - 1] : [append ? start - 2 : 0, activeCount - 2];
  const edited = index => index >= start && index < end;
  for (const index of probes) {
    const y = ((Number(edited(index)) + Number(edited(index + 1))) * shift) / 2;
    const hit = await pickSegment(index, y);
    if (hit?.layer !== layer || hit.target.kind !== 'segment' || hit.target.index !== index) {
      throw new Error(`Expected trajectory segment ${index} after ${operation}.`);
    }
    if (y && (await pickSegment(index, -y))) throw new Error(`Found stale trajectory segment ${index}.`);
  }
  if (append && (await pickSegment(activeCount - 1, 0))) throw new Error('Found a segment past the active trajectory.');

  function pickSegment(index, y) {
    const x = (pathX(index, vertices) + pathX(index + 1, vertices)) / 2;
    const point = scene.getClientPoint([x, y, 0]);
    if (point?.visibility !== 'visible') {
      throw new Error(`Trajectory segment ${index} is outside the submitted view after ${operation}.`);
    }
    return scene.pick(point.clientX, point.clientY);
  }
}
