// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LINE_VERTEX, MARKER } from '@nvidia-elements/scene';
import { CubeBuffer } from '@nvidia-elements/scene/cubes';

import { waitForAnimationFrames } from '@internals/testing/performance';
import {
  createPointBuffer,
  createCubeBuffer,
  createTriangleVertexBuffer,
  createLineVertexBuffer,
  fieldOffset
} from './buffers.js';
import { getTextureImage, type SceneFixture } from './fixture.js';
import { labelEditTrafficProbe } from './labels.js';
import { createProbeScene, requireObserver, type WorkloadObserver } from './probe-scene.js';
import type { ProfileOperations } from './profile-operations.js';
import { shaderCoverageMarkerCount } from './profiles.js';

/** Runs one observer-backed structural operation for each named matrix profile. */
export async function runProfileProbe(fixture: SceneFixture, operations: ProfileOperations) {
  const { profile } = fixture;
  if (profile.mode === 'shader-coverage') return { profile: profile.name, snapshot: await shaderCoverageProbe() };
  if (profile.mode === 'baseline' || profile.mode === 'translucent') {
    throw new Error(`No matrix probe is available for profile ${profile.name}.`);
  }
  const observer = requireObserver();
  observer.reset();
  const evidence = await probeProfile(fixture, { mode: profile.mode, operations, observer });
  return { profile: profile.name, ...evidence };
}

type MatrixProbeOptions = {
  mode: Exclude<SceneFixture['profile']['mode'], 'baseline' | 'translucent' | 'shader-coverage'>;
  operations: ProfileOperations;
  observer: WorkloadObserver;
};

async function probeProfile(fixture: SceneFixture, { mode, operations, observer }: MatrixProbeOptions) {
  const { scene, profileLayers } = fixture;
  switch (mode) {
    case 'partitioned-storage':
      operations.triggerPartitionedStorageUpdate();
      await operations.requestPick('partitioned-storage-pick');
      await scene.renderComplete;
      return {
        expectedPartialWriteBytes: 2 * LINE_VERTEX.stride,
        partitionEvidenceAvailable: false,
        snapshot: observer.snapshot()
      };
    case 'mesh-updates':
      return probeMesh(fixture, observer);
    case 'labels-10k':
      return labelEditTrafficProbe(scene, profileLayers.labels, observer);
    case 'camera-composition':
      return probeCamera(fixture, observer, operations.triggerCameraComposition);
    case 'body-edits':
      return probeBody(fixture, observer);
    case 'layer-tracking':
      return probeTracking(fixture, observer);
    case 'lazy-recovery':
      await operations.reconnectLoop(1);
      return { sceneConnected: scene.isConnected, snapshot: observer.snapshot() };
  }
}

async function probeMesh({ scene, profileLayers, meshMarkerSource }: SceneFixture, observer: WorkloadObserver) {
  const mesh = profileLayers.mesh;
  if (!mesh || !meshMarkerSource) throw new Error('Mesh update profile did not create its mesh instance source.');
  const bytes = meshMarkerSource.mutableBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = fieldOffset(MARKER, 'position') + 8;
  view.setFloat32(offset, view.getFloat32(offset, true) + 0.01, true);
  mesh.publish({ count: 1, start: 0 });
  const position = mesh.geometry?.positions;
  if (!position) throw new Error('Mesh update probe has no positions.');
  position[2] = position[2] === 0 ? 0.5 : 0;
  mesh.publishGeometry({ attribute: 'positions', count: 1, start: 0 });
  await mesh.setTexture(await getTextureImage());
  await scene.renderComplete;
  return {
    // Only the source position crosses the queue; compute writes expanded positions and normals.
    expectedSourceWriteBytes: 3 * Float32Array.BYTES_PER_ELEMENT,
    expectedInstanceWriteBytes: MARKER.stride,
    snapshot: observer.snapshot()
  };
}

async function probeCamera(
  { scene, profileLayers, camera }: SceneFixture,
  observer: WorkloadObserver,
  triggerCameraComposition: () => void
) {
  const { camera: followCamera, frame } = profileLayers;
  if (!followCamera || !frame)
    throw new Error('Camera composition profile did not create its camera and target frame.');
  const previousPosition = frame.position;
  const orbitTheta = camera.azimuth;
  triggerCameraComposition();
  await Promise.all([camera.updateComplete, followCamera.updateComplete, frame.updateComplete]);
  await scene.renderComplete;
  const framePosition = frame.position;
  if (!previousPosition || !framePosition) throw new Error('Camera probe target frame has no position.');
  return {
    after: { framePosition: [...framePosition], orbitTheta: camera.azimuth },
    before: { framePosition: [...previousPosition], orbitTheta },
    cameraCount: scene.querySelectorAll('nve-scene-camera').length,
    followFrame: followCamera.frame,
    snapshot: observer.snapshot()
  };
}

async function probeBody({ scene, profileLayers }: SceneFixture, observer: WorkloadObserver) {
  const { body, shape } = profileLayers;
  if (!body || !shape) throw new Error('Body edit profile did not create a body shape.');
  body.geometry = null;
  await body.updateComplete;
  if (!body.contains(shape)) body.append(shape);
  shape.position = [1, 0, 0];
  await Promise.all([body.updateComplete, shape.updateComplete]);
  await scene.renderComplete;
  const declarativeChildPresent = body.contains(shape);
  shape.remove();
  await body.updateComplete;
  body.geometry = [{ position: [2, 0, 0], type: 'cube' }];
  await body.updateComplete;
  await scene.renderComplete;
  return {
    bulkShapeCount: body.geometry.length,
    declarativeChildPresent,
    declarativeChildPresentDuringBulk: body.contains(shape),
    declarativePosition: [...shape.position],
    snapshot: observer.snapshot()
  };
}

async function probeTracking({ scene, profileLayers }: SceneFixture, observer: WorkloadObserver) {
  const layer = profileLayers.trackingLayer;
  if (!layer) throw new Error('Layer tracking profile did not create a stream layer.');
  layer.size = 4;
  await layer.updateComplete;
  const parent = layer.parentElement;
  const wasConnected = layer.isConnected;
  layer.remove();
  parent?.append(layer);
  await layer.updateComplete;
  await scene.renderComplete;
  return {
    layerCount: scene.querySelectorAll('nve-scene-points, nve-scene-cubes').length,
    reconnected: layer.isConnected,
    snapshot: observer.snapshot(),
    wasConnected
  };
}

export async function shaderCoverageProbe() {
  const observer = requireObserver();
  const probe = createProbeScene(createPointBuffer(1, 255, 0x13579bdf));
  const markers = document.createElement('nve-scene-cubes');
  const compactMarkers = document.createElement('nve-scene-cubes');
  const triangles = document.createElement('nve-scene-triangles');
  const lines = document.createElement('nve-scene-lines');
  const mesh = document.createElement('nve-scene-mesh');
  const directSource = new CubeBuffer({ capacity: 2 });
  directSource.add({ color: [1, 1, 1, 1], outlineColor: [0, 0, 0, 1] });
  directSource.add({ color: [1, 1, 1, 0.5], outlineColor: [0, 0, 0, 0.5] });
  markers.source = directSource;
  markers.interactive = true;
  compactMarkers.source = createCubeBuffer(shaderCoverageMarkerCount, 255);
  triangles.source = createTriangleVertexBuffer(3, 255);
  lines.topology = 'loop';
  lines.source = createLineVertexBuffer(4, 128);
  mesh.interactive = true;
  mesh.geometry = {
    colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]),
    positions: new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]),
    uvs: new Float32Array([0, 0, 1, 0, 0.5, 1])
  };
  probe.points.interactive = true;
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 1;
  textureCanvas.height = 1;
  const texture = await createImageBitmap(textureCanvas);
  const textureCapture = await mesh.setTexture(texture);
  probe.scene.append(markers, compactMarkers, triangles, lines, mesh);
  observer.reset();
  document.body.append(probe.scene);
  await probe.scene.renderComplete;
  const canvas = probe.scene.shadowRoot?.querySelector('canvas');
  if (!canvas) throw new Error('The shader coverage scene canvas is unavailable.');
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new PointerEvent('pointermove', {
      bubbles: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      composed: true
    })
  );
  await waitForAnimationFrames(9);
  const snapshot = observer.snapshot();
  probe.scene.remove();
  await waitForAnimationFrames(4);
  if (textureCapture.status !== 'applied') throw new Error('The shader coverage texture capture did not apply.');
  return snapshot;
}
