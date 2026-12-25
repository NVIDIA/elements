// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { MARKER, POINT } from '@nvidia-elements/scene';
import { PointBuffer } from '@nvidia-elements/scene/points';

import { waitForAnimationFrames } from '@internals/testing/performance';
import { fieldOffset, setMarkerAlpha } from './buffers.js';
import { createFixture, getTextureImage, TRIANGLE_VERTEX_COUNT, LINE_VERTEX_COUNT } from './fixture.js';
import {
  closeLabelOutputProbe,
  openLabelOutputProbe,
  publishLabelOutputEdits,
  pickLabelOutputProbe
} from './labels.js';
import { detectionMarkerOutputProbe, scatteredMarkerOutputProbe } from './marker-probes.js';
import { createMeasurements } from './measurements.js';
import { requireObserver } from './probe-scene.js';
import { createProfileOperations } from './profile-operations.js';
import { runProfileProbe, shaderCoverageProbe } from './profile-probes.js';
import { type WorkloadProfile, resolveProfile } from './profiles.js';
import {
  coalescedPublicationProbe,
  fanoutProbe,
  featureIdentityProbe,
  linePublicationProbe,
  preparedPlanarPublicationProbe,
  uniformTrafficProbe
} from './publication-probes.js';

const MARKER_PUBLISH_COUNT = 100;
const layout = new CSSStyleSheet();
layout.replaceSync(`
  html, body { margin: 0; overflow: hidden; }
  nve-scene { display: block; width: 1280px; height: 720px; background: rgb(8 12 18); }
`);
document.adoptedStyleSheets.push(layout);
const navigationStart = performance.getEntriesByName('fixture-start', 'mark')[0]?.startTime ?? 0;
const markerPositionOffset = fieldOffset(MARKER, 'position');
const { category, ...settings } = resolveProfile(new URLSearchParams(location.search).get('profile'));
const mode = 'mode' in settings ? settings.mode : settings.name;
const profile: WorkloadProfile = { ...settings, mode, translucent: mode === 'translucent' };
const profileMarkerPublishCount = Math.min(MARKER_PUBLISH_COUNT, profile.markerCount);
const fixture = await createFixture(profile);
const {
  scene,
  camera,
  points,
  markers,
  triangles,
  lines,
  profileLayers,
  opaquePointSources,
  translucentPointSources,
  markerSource,
  triangleSources,
  lineSources
} = fixture;

let activePointSources = profile.translucent ? translucentPointSources : opaquePointSources;
let planarPointInput: { colors: Uint8Array; positions: Float32Array } | undefined;
let pointSourceIndex: 0 | 1 = 0;
let markerPublishIndex = 0;
let cameraHandle = 0;
let paused = false;
const intervals: ReturnType<typeof setInterval>[] = [];

points.source = activePointSources[0];
markers.source = markerSource;
triangles.source = profile.translucent ? triangleSources.translucent : triangleSources.opaque;
lines.source = profile.translucent ? lineSources.translucent : lineSources.opaque;
const initialization = { readyMs: 0, workloadPreparationMs: performance.now() - navigationStart };
const initializationStart = performance.now();
document.body.append(scene);

const baselineUpdateTraffic =
  category === 'streaming'
    ? {
        expectedDynamicBytesPerSecond:
          profile.pointCount * POINT.stride * 10 + profileMarkerPublishCount * MARKER.stride * 30,
        markerPublishBytes: profileMarkerPublishCount * MARKER.stride,
        markerPublishesPerSecond: 30,
        pointUpdateBytes: profile.pointCount * POINT.stride,
        pointUpdatesPerSecond: 10
      }
    : {
        expectedDynamicBytesPerSecond: null,
        markerPublishBytes: 0,
        markerPublishesPerSecond: 0,
        pointUpdateBytes: 0,
        pointUpdatesPerSecond: 0
      };

const measurements = createMeasurements({
  scene,
  profile,
  category,
  initialization,
  expectedDynamicBytesPerSecond: baselineUpdateTraffic.expectedDynamicBytesPerSecond
});
const { noteUpdate, startMeasurement, stopMeasurement, report } = measurements;
const operations = createProfileOperations(fixture, measurements, reconnectLoop);
const ready = initialize();

export default {
  closeLabelOutputProbe,
  coalescedPublicationProbe,
  colorSubmissionProbe,
  detectionMarkerOutputProbe,
  expectedDynamicBytesPerSecond: baselineUpdateTraffic.expectedDynamicBytesPerSecond,
  fanoutProbe,
  featureIdentityProbe: () => featureIdentityProbe(fixture),
  getCanvasSize,
  getProfile: () => ({
    ...profile,
    ...baselineUpdateTraffic,
    lineVertexCount: LINE_VERTEX_COUNT,
    markerPublishCount: profileMarkerPublishCount,
    markerCount: profile.markerCount,
    pointStride: POINT.stride,
    markerStride: MARKER.stride,
    triangleVertexCount: TRIANGLE_VERTEX_COUNT
  }),
  linePublicationProbe,
  openLabelOutputProbe,
  pause,
  pickLabelOutputProbe,
  preparePlanarPoints,
  preparedPlanarPublicationProbe,
  publishLabelOutputEdits,
  ready,
  recoverDevice,
  reconnectLoop,
  report,
  resize,
  resume,
  runProfileProbe: () => runProfileProbe(fixture, operations),
  scatteredMarkerOutputProbe,
  shaderCoverageProbe,
  setOpaque: () => setTransparency(false),
  setInteraction,
  setTranslucent: () => setTransparency(true),
  startMeasurement,
  stopMeasurement,
  teardown,
  triggerCameraMove,
  triggerMarkerPublish: async (start: number) => {
    publishMarkerRange(start);
    await scene.renderComplete;
  },
  triggerScatteredMarkerPublish,
  triggerAutomaticPointer,
  triggerPlanarPointUpdate,
  triggerPointUpdate: () => triggerPointUpdate(true),
  uniformTrafficProbe,
  waitForIdleFrames: () => waitForAnimationFrames(9)
};

async function initialize() {
  await scene.ready;
  if (profileLayers.mesh) await profileLayers.mesh.setTexture(await getTextureImage());
  initialization.readyMs = performance.now() - initializationStart;
  startWorkload();
  return { readyDuration: initialization.readyMs };
}

function startWorkload() {
  if (intervals.length > 0) return;
  if (category === 'streaming') {
    intervals.push(setInterval(() => void triggerPointUpdate(), 100));
    intervals.push(setInterval(triggerMarkerPublish, 1000 / 30));
    intervals.push(
      setInterval(() => {
        if (!paused) void measurements.requestPick();
      }, 100)
    );
  } else {
    const intervalMs = profile.mode === 'lazy-recovery' ? 5_000 : profile.mode === 'labels-10k' ? 1000 / 30 : 100;
    intervals.push(
      setInterval(() => {
        if (!paused) void operations.update();
      }, intervalMs)
    );
  }
  cameraHandle = requestAnimationFrame(frame);
}

function frame(now: number) {
  measurements.noteFrame(now);
  if (!paused) camera.azimuth = (camera.azimuth + 0.0025) % (Math.PI * 2);
  cameraHandle = requestAnimationFrame(frame);
}

async function triggerPointUpdate(force = false) {
  if (paused && !force) return;
  pointSourceIndex = pointSourceIndex === 0 ? 1 : 0;
  noteUpdate('point');
  points.source = activePointSources[pointSourceIndex];
  if (force) await scene.renderComplete;
}

async function preparePlanarPoints() {
  const positions = new Float32Array(profile.pointCount * 3);
  const colors = new Uint8Array(profile.pointCount * 4).fill(255);
  for (let index = 0; index < profile.pointCount; index += 1) {
    positions[index * 3] = (index % 500) * 0.05 - 12.5;
    positions[index * 3 + 1] = Math.floor(index / 500) * 0.05 - 5;
  }
  planarPointInput = { colors, positions };
  points.source = new PointBuffer({ capacity: profile.pointCount }).setCount(profile.pointCount);
  points.publishPlanar(positions, colors);
  await scene.renderComplete;
}

async function triggerPlanarPointUpdate() {
  if (!planarPointInput) throw new Error('The planar workload is not initialized.');
  const { colors, positions } = planarPointInput;
  positions[2] = (positions[2] ?? 0) + 0.01;
  points.publishPlanar(positions, colors);
  await scene.renderComplete;
}

async function colorSubmissionProbe() {
  const { observeSubmissions } = await import('../playback/browser.js');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('WebGPU adapter is unavailable.');
  const device = await adapter.requestDevice();
  const controller = new AbortController();
  let count = 0;
  try {
    observeSubmissions(scene, () => count++, { signal: controller.signal });
    await triggerCameraMove();
    const color = count;
    await scene.pick(640, 360);
    const pick = count - color;

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(
      device.createComputePipeline({
        layout: 'auto',
        compute: { module: device.createShaderModule({ code: '@compute @workgroup_size(1) fn main() {}' }) }
      })
    );
    pass.dispatchWorkgroups(1);
    pass.end();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    return { color, pick, compute: count - color - pick, observed: Boolean(globalThis.__webgpuTestObserver) };
  } finally {
    controller.abort();
    device.destroy();
  }
}

async function triggerCameraMove() {
  camera.azimuth += 0.25;
  await scene.renderComplete;
}

function triggerMarkerPublish() {
  if (paused) return;
  noteUpdate('marker');
  const start = (markerPublishIndex * profileMarkerPublishCount) % profile.markerCount;
  markerPublishIndex += 1;
  publishMarkerRange(start);
}

function publishMarkerRange(start: number) {
  const bytes = markerSource.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = start; index < Math.min(start + profileMarkerPublishCount, profile.markerCount); index += 1) {
    const offset = index * MARKER.stride + markerPositionOffset + 8;
    view.setFloat32(offset, view.getFloat32(offset, true) + 0.0005, true);
  }
  markers.publish({ count: profileMarkerPublishCount, start });
}

async function triggerScatteredMarkerPublish(count: number) {
  const bytes = markerSource.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const step = profile.markerCount / count;
  const ranges = Array.from({ length: count }, (_, index) => {
    const start = index * step;
    const offset = start * MARKER.stride + markerPositionOffset + 8;
    view.setFloat32(offset, view.getFloat32(offset, true) + 0.0005, true);
    return { count: 1, start };
  });
  markers.publish({ ranges });
  await scene.renderComplete;
}

async function pause() {
  paused = true;
  await measurements.waitForPicks();
  await scene.renderComplete;
}

function resume() {
  paused = false;
}

async function setTransparency(translucent: boolean) {
  activePointSources = translucent ? translucentPointSources : opaquePointSources;
  pointSourceIndex = 0;
  points.source = activePointSources[0];
  setMarkerAlpha(markerSource, translucent ? 128 : 255);
  markers.publish({ count: profile.markerCount, start: 0 });
  triangles.source = translucent ? triangleSources.translucent : triangleSources.opaque;
  lines.source = translucent ? lineSources.translucent : lineSources.opaque;
  await scene.renderComplete;
}

async function resize(width: number, height: number) {
  scene.style.width = `${width}px`;
  scene.style.height = `${height}px`;
  // Give ResizeObserver a layout pass before requesting the resized color frame.
  await waitForAnimationFrames(2);
  await scene.renderComplete;
  return getCanvasSize();
}

function getCanvasSize() {
  const canvas = scene.shadowRoot?.querySelector('canvas');
  return canvas ? { height: canvas.height, width: canvas.width } : null;
}

async function setInteraction(enabled: boolean) {
  points.interactive = enabled;
  await points.updateComplete;
  await scene.renderComplete;
}

async function triggerAutomaticPointer() {
  const canvas = scene.shadowRoot?.querySelector('canvas');
  if (!canvas) throw new Error('The scene canvas is unavailable.');
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      composed: true
    })
  );
  // Include pointer dispatch, pick readback, and the no-pick control in the same window.
  await waitForAnimationFrames(9);
}

async function recoverDevice() {
  const observer = requireObserver();
  const lost = new Promise(resolve => scene.addEventListener('nve-scene-error', resolve, { once: true }));
  observer.destroyLatestDevice();
  await lost;
  await scene.renderComplete;
}

async function reconnectLoop(count: number) {
  const wasPaused = paused;
  paused = true;
  try {
    for (let iteration = 0; iteration < count; iteration += 1) {
      scene.remove();
      await waitForAnimationFrames(3);
      document.body.append(scene);
      await scene.ready;
      // Preserve the reconnect observation window in the timed lifecycle workload.
      await waitForAnimationFrames(4);
    }
  } finally {
    paused = wasPaused;
  }
}

async function teardown() {
  measurements.disconnect();
  paused = true;
  intervals.splice(0).forEach(clearInterval);
  cancelAnimationFrame(cameraHandle);
  await measurements.waitForPicks();
  scene.remove();
  await waitForAnimationFrames(4);
}
