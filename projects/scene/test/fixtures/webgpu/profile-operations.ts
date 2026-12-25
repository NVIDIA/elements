// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LINE_VERTEX, MARKER } from '@nvidia-elements/scene';

import { fieldOffset, MESH_GRID_SIZE } from './buffers.js';
import { getTextureImage, LINE_VERTEX_COUNT, type SceneFixture } from './fixture.js';
import { publishLabelPositions } from './labels.js';
import type { WorkloadMeasurements } from './measurements.js';

export type ProfileOperations = ReturnType<typeof createProfileOperations>;

export function createProfileOperations(
  fixture: SceneFixture,
  { noteProfileOperation, requestPick }: Pick<WorkloadMeasurements, 'noteProfileOperation' | 'requestPick'>,
  reconnectLoop: (count: number) => Promise<void>
) {
  const { profile, camera, profileLayers, meshMarkerSource, lines, lineSources, labelSource } = fixture;
  let meshGeometryRevision = 0;
  let bodyEditRevision = 0;
  let profileOperationPending = false;
  let profileOperationRevision = 0;

  return { update, triggerPartitionedStorageUpdate, requestPick, triggerCameraComposition, reconnectLoop };

  function alternateStorageOperation() {
    if (profileOperationRevision % 2 === 0) triggerPartitionedStorageUpdate();
    else void requestPick('partitioned-storage-pick');
  }

  async function update() {
    if (profileOperationPending) return;
    profileOperationPending = true;
    try {
      if (profile.mode === 'shader-coverage') {
        noteProfileOperation('shader-coverage-camera-motion');
        camera.azimuth = (camera.azimuth + 0.04) % (Math.PI * 2);
      } else if (profile.mode === 'partitioned-storage') {
        alternateStorageOperation();
      } else if (profile.mode === 'mesh-updates') {
        await triggerMeshUpdate();
      } else if (profile.mode === 'labels-10k') {
        triggerLabelUpdate();
      } else if (profile.mode === 'camera-composition') {
        triggerCameraComposition();
      } else if (profile.mode === 'body-edits') {
        triggerBodyEdit();
      } else if (profile.mode === 'layer-tracking') {
        triggerLayerTrackingUpdate();
      } else if (profile.mode === 'lazy-recovery') {
        await triggerLazyReconnect();
      }
      profileOperationRevision += 1;
    } finally {
      profileOperationPending = false;
    }
  }

  async function triggerMeshUpdate() {
    const mesh = profileLayers.mesh;
    if (!mesh || !meshMarkerSource) throw new Error('Mesh update profile did not create its mesh instance source.');
    const step = profileOperationRevision % 3;
    if (step === 0) {
      noteProfileOperation('mesh-instance-edit');
      const bytes = meshMarkerSource.mutableBytes;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const offset = fieldOffset(MARKER, 'position') + 8;
      view.setFloat32(offset, view.getFloat32(offset, true) + 0.01, true);
      mesh.publish({ count: 1, start: 0 });
      return;
    }
    if (step === 1) {
      noteProfileOperation('mesh-derived-geometry-update');
      meshGeometryRevision += 1;
      const position = mesh.geometry?.positions;
      if (!position) throw new Error('Mesh update profile has no positions.');
      const vertex = meshGeometryRevision % (MESH_GRID_SIZE * MESH_GRID_SIZE);
      position[vertex * 3 + 2] = meshGeometryRevision % 2 === 0 ? 0 : 0.5;
      mesh.publishGeometry({ attribute: 'positions', count: 1, start: vertex });
      return;
    }
    noteProfileOperation('mesh-texture-replacement');
    await mesh.setTexture(await getTextureImage());
  }

  function triggerPartitionedStorageUpdate() {
    const source = lineSources.opaque;
    const count = 2;
    const start = (profileOperationRevision * count) % (LINE_VERTEX_COUNT - count);
    const bytes = source.mutableBytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const positionOffset = fieldOffset(LINE_VERTEX, 'position');
    const offset = start * LINE_VERTEX.stride + positionOffset;
    noteProfileOperation('partitioned-storage-update');
    view.setFloat32(offset, view.getFloat32(offset, true) + 0.001, true);
    lines.publish({ count, start });
  }

  function triggerLabelUpdate() {
    const labels = profileLayers.labels;
    if (!labels || !labelSource) throw new Error('The label workload did not create its packed source.');
    noteProfileOperation('label-numeric-publication');
    if (profileOperationRevision % 15 === 0) {
      noteProfileOperation('label-text-preparation');
      labelSource.at(0).text = profileOperationRevision % 30 === 0 ? 'value-000000' : 'label-000000';
    }
    publishLabelPositions(labels, labelSource, (profileOperationRevision % 120) * 0.0005);
    if (profileOperationRevision % 15 === 0) void requestPick('label-glyph-pick');
  }

  function triggerCameraComposition() {
    const { camera: followCamera, frame } = profileLayers;
    if (!followCamera || !frame)
      throw new Error('Camera composition profile did not create its camera and target frame.');
    noteProfileOperation('camera-composition-edit');
    camera.azimuth = (camera.azimuth + 0.04) % (Math.PI * 2);
    frame.position = [profileOperationRevision % 3, profileOperationRevision % 2, 0];
  }

  function triggerBodyEdit() {
    const { body, shape } = profileLayers;
    if (!body || !shape) throw new Error('Body edit profile did not create a body shape.');
    bodyEditRevision += 1;
    if (bodyEditRevision % 2 === 0) {
      noteProfileOperation('body-bulk-assignment');
      shape.remove();
      body.geometry = [{ position: [bodyEditRevision % 5, 0, 0], type: 'cube' }];
      return;
    }
    noteProfileOperation('body-declarative-edit');
    body.geometry = null;
    if (!body.contains(shape)) body.append(shape);
    shape.position = [bodyEditRevision % 5, 0, 0];
  }

  function triggerLayerTrackingUpdate() {
    const layer = profileLayers.trackingLayer;
    if (!layer) throw new Error('Layer tracking profile did not create a stream layer.');
    if (profileOperationRevision % 2 === 0) {
      noteProfileOperation('layer-edit');
      layer.size = profileOperationRevision % 4 === 0 ? 3 : 4;
      return;
    }
    noteProfileOperation('layer-reinsertion');
    const parent = layer.parentElement;
    layer.remove();
    parent?.append(layer);
  }

  async function triggerLazyReconnect() {
    noteProfileOperation('scene-reconnect');
    await reconnectLoop(1);
  }
}
