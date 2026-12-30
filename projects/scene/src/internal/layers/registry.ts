// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type StreamSceneLayerKind = 'point' | 'line' | 'triangle';
export type MeshSceneLayerKind = 'mesh' | 'body' | 'polygon';

export type SceneLayerKind = StreamSceneLayerKind | MeshSceneLayerKind | 'label' | 'marker' | 'heightfield';

const SCENE_BODY_TAG = 'nve-scene-body';
export const SCENE_SHAPE_TAG = 'nve-scene-shape';
const SCENE_MESH_TAG = 'nve-scene-mesh';

const layerKinds = new Map<string, SceneLayerKind>([
  ['nve-scene-labels', 'label'],
  ['nve-scene-arrows', 'marker'],
  ['nve-scene-cones', 'marker'],
  ['nve-scene-cubes', 'marker'],
  ['nve-scene-cylinders', 'marker'],
  ['nve-scene-pyramids', 'marker'],
  ['nve-scene-spheres', 'marker'],
  ['nve-scene-axes', 'line'],
  ['nve-scene-gridlines', 'line'],
  ['nve-scene-lines', 'line'],
  ['nve-scene-points', 'point'],
  ['nve-scene-triangles', 'triangle'],
  [SCENE_MESH_TAG, 'mesh'],
  [SCENE_BODY_TAG, 'body'],
  ['nve-scene-polygon', 'polygon'],
  ['nve-scene-heightfield', 'heightfield']
]);

export const SCENE_LAYER_SELECTOR = [...layerKinds.keys()].join(',');
export const getSceneLayerKind = layerKinds.get.bind(layerKinds);

export function isStreamSceneLayerKind(kind: SceneLayerKind): kind is StreamSceneLayerKind {
  return kind === 'line' || kind === 'point' || kind === 'triangle';
}

/** Direct mesh children compile into their body instead of rendering as separate layers. */
export function isSceneBodyPart(element: Element): boolean {
  return element.localName === SCENE_MESH_TAG && element.parentElement?.localName === SCENE_BODY_TAG;
}
