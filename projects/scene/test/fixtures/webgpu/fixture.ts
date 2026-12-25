// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CubeBuffer } from '@nvidia-elements/scene/cubes';

import {
  createCubeBuffer,
  createGenericMarkerBuffer,
  createLineVertexBuffer,
  createMeshGeometry,
  createMeshGridGeometry,
  createPointBuffer,
  createTriangleVertexBuffer
} from './buffers.js';
import { createLabelBuffer, LABEL_COUNT } from './labels.js';
import type { WorkloadProfile } from './profiles.js';
import '@nvidia-elements/scene/arrows/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/frame/define.js';
import '@nvidia-elements/scene/lines/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/labels/define.js';
import '@nvidia-elements/scene/points/define.js';
import '@nvidia-elements/scene/scene/define.js';
import '@nvidia-elements/scene/triangles/define.js';

export const TRIANGLE_VERTEX_COUNT = 30_000;
export const LINE_VERTEX_COUNT = 600;

type PointSources = readonly [ReturnType<typeof createPointBuffer>, ReturnType<typeof createPointBuffer>];

export type SceneFixture = Awaited<ReturnType<typeof createFixture>>;

export async function createFixture(profile: WorkloadProfile) {
  const scene = document.createElement('nve-scene');
  scene.setAttribute('aria-label', `Scene performance workload: ${profile.name}`);
  const camera = document.createElement('nve-scene-camera');
  camera.setAttribute('behavior', 'orbit');
  camera.setAttribute('target', '[0,0,0]');
  camera.setAttribute('distance', '58');
  camera.setAttribute('polar-angle', '1.08');
  camera.setAttribute('azimuth', '0');
  const points = document.createElement('nve-scene-points');
  points.setAttribute('size', '2');
  const markers = document.createElement('nve-scene-cubes');
  const triangles = document.createElement('nve-scene-triangles');
  const lines = document.createElement('nve-scene-lines');
  lines.setAttribute('width-unit', 'pixel');
  lines.setAttribute('topology', 'segments');
  scene.append(camera, points, markers, triangles, lines);
  const { profileLayers, labelSource } = await addProfileLayers(profile, { scene, points, markers, lines });

  const pointSources: PointSources = [
    createPointBuffer(profile.pointCount, profile.translucent ? 128 : 255, 0x1a2b3c4d),
    createPointBuffer(profile.pointCount, profile.translucent ? 128 : 255, 0x5e6f7788)
  ];
  const opaquePointSources: PointSources = profile.translucent
    ? [createPointBuffer(profile.pointCount, 255, 0x1a2b3c4d), createPointBuffer(profile.pointCount, 255, 0x5e6f7788)]
    : pointSources;
  const translucentPointSources: PointSources = profile.translucent
    ? pointSources
    : [createPointBuffer(profile.pointCount, 128, 0x1a2b3c4d), createPointBuffer(profile.pointCount, 128, 0x5e6f7788)];
  const markerSource = createCubeBuffer(profile.markerCount, profile.translucent ? 128 : 255);
  const triangleSources = {
    opaque: createTriangleVertexBuffer(TRIANGLE_VERTEX_COUNT, 255),
    translucent: createTriangleVertexBuffer(TRIANGLE_VERTEX_COUNT, 128)
  };
  const lineSources = {
    opaque: createLineVertexBuffer(LINE_VERTEX_COUNT, 255),
    translucent: createLineVertexBuffer(LINE_VERTEX_COUNT, 128)
  };
  const meshMarkerSource = profileLayers.mesh ? createGenericMarkerBuffer(2, 255) : null;
  if (profileLayers.mesh && meshMarkerSource) profileLayers.mesh.source = meshMarkerSource;
  return {
    profile,
    scene,
    camera,
    points,
    markers,
    triangles,
    lines,
    profileLayers,
    labelSource,
    opaquePointSources,
    translucentPointSources,
    markerSource,
    triangleSources,
    lineSources,
    meshMarkerSource
  };
}

type ProfileLayers = {
  camera: HTMLElementTagNameMap['nve-scene-camera'] | null;
  frame: HTMLElementTagNameMap['nve-scene-frame'] | null;
  labels: HTMLElementTagNameMap['nve-scene-labels'] | null;
  mesh: HTMLElementTagNameMap['nve-scene-mesh'] | null;
  body: HTMLElementTagNameMap['nve-scene-body'] | null;
  shape: HTMLElementTagNameMap['nve-scene-shape'] | null;
  trackingLayer: HTMLElementTagNameMap['nve-scene-points'] | null;
};

type BaseLayers = {
  scene: HTMLElementTagNameMap['nve-scene'];
  points: HTMLElementTagNameMap['nve-scene-points'];
  markers: HTMLElementTagNameMap['nve-scene-cubes'];
  lines: HTMLElementTagNameMap['nve-scene-lines'];
};

async function addProfileLayers(profile: WorkloadProfile, { scene, points, markers, lines }: BaseLayers) {
  const profileLayers: ProfileLayers = {
    camera: null,
    frame: null,
    labels: null,
    mesh: null,
    body: null,
    shape: null,
    trackingLayer: null
  };
  let labelSource = null;

  if (profile.mode === 'camera-composition') {
    const frame = document.createElement('nve-scene-frame');
    frame.name = 'workload-target';
    frame.position = [0, 0, 0];
    const followCamera = document.createElement('nve-scene-camera');
    followCamera.setAttribute('behavior', 'follow');
    followCamera.setAttribute('frame', 'workload-target');
    scene.append(frame, followCamera);
    profileLayers.camera = followCamera;
    profileLayers.frame = frame;
  }
  if (profile.mode === 'mesh-updates' || profile.mode === 'shader-coverage') {
    const mesh = document.createElement('nve-scene-mesh');
    mesh.geometry = profile.mode === 'mesh-updates' ? createMeshGridGeometry(1) : createMeshGeometry(1);
    await mesh.loadComplete;
    mesh.interactive = profile.mode === 'shader-coverage';
    scene.append(mesh);
    profileLayers.mesh = mesh;
  }
  if (profile.mode === 'body-edits') {
    const body = document.createElement('nve-scene-body');
    const shape = document.createElement('nve-scene-shape');
    body.append(shape);
    scene.append(body);
    profileLayers.body = body;
    profileLayers.shape = shape;
  }
  if (profile.mode === 'labels-10k') {
    const labels = document.createElement('nve-scene-labels');
    labelSource = createLabelBuffer(LABEL_COUNT);
    labels.source = labelSource;
    labels.interactive = true;
    scene.append(labels);
    profileLayers.labels = labels;
  }
  if (profile.mode === 'layer-tracking') profileLayers.trackingLayer = appendTrackingLayers(scene);
  if (profile.mode === 'shader-coverage') {
    const directMarkers = document.createElement('nve-scene-cubes');
    const directSource = new CubeBuffer({ capacity: 2 });
    directSource.add({ color: [1, 1, 1, 1], outlineColor: [0, 0, 0, 1] });
    directSource.add({ color: [1, 1, 1, 0.5], outlineColor: [0, 0, 0, 0.5] });
    directMarkers.source = directSource;
    directMarkers.interactive = true;
    lines.topology = 'loop';
    lines.source = createLineVertexBuffer(4, 128);
    points.interactive = true;
    markers.interactive = true;
    scene.append(directMarkers);
  }
  if (profile.mode === 'partitioned-storage') {
    lines.setAttribute('topology', 'strip');
    points.interactive = true;
  }
  return { profileLayers, labelSource };
}

function appendTrackingLayers(scene: HTMLElementTagNameMap['nve-scene']) {
  const firstPoints = document.createElement('nve-scene-points');
  for (let index = 0; index < 12; index += 1) {
    const layer =
      index === 0 ? firstPoints : document.createElement(index % 2 === 0 ? 'nve-scene-points' : 'nve-scene-cubes');
    layer.setAttribute('aria-label', `Layer ${index}`);
    scene.append(layer);
  }
  return firstPoints;
}

let textureImagePromise: Promise<ImageBitmap> | undefined;

export function getTextureImage() {
  textureImagePromise ??= (async () => {
    const canvas = document.createElement('canvas');
    canvas.height = 1;
    canvas.width = 1;
    return createImageBitmap(canvas);
  })();
  return textureImagePromise;
}
