// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type StreamSceneLayerKind = 'point' | 'line' | 'triangle';
export type MeshSceneLayerKind = 'mesh' | 'body' | 'polygon';

export type SceneLayerKind = StreamSceneLayerKind | MeshSceneLayerKind | 'label' | 'marker' | 'heightfield';

const SCENE_BODY_TAG = 'nve-scene-body';
export const SCENE_SHAPE_TAG = 'nve-scene-shape';
const SCENE_MESH_TAG = 'nve-scene-mesh';

const SCENE_LAYER_SPECS = [
  ['label', 'nve-scene-labels'],
  ['marker', 'nve-scene-arrows'],
  ['marker', 'nve-scene-cones'],
  ['marker', 'nve-scene-cubes'],
  ['marker', 'nve-scene-cylinders'],
  ['marker', 'nve-scene-pyramids'],
  ['marker', 'nve-scene-spheres'],
  ['line', 'nve-scene-axes'],
  ['line', 'nve-scene-gridlines'],
  ['line', 'nve-scene-lines'],
  ['point', 'nve-scene-points'],
  ['triangle', 'nve-scene-triangles'],
  ['mesh', SCENE_MESH_TAG],
  ['body', SCENE_BODY_TAG],
  ['polygon', 'nve-scene-polygon'],
  ['heightfield', 'nve-scene-heightfield']
] as const satisfies readonly (readonly [kind: SceneLayerKind, tag: string])[];

const specsByTag = new Map<string, ReturnType<typeof createSpec>>(
  SCENE_LAYER_SPECS.map(([kind, tag]) => [tag, createSpec(kind, tag)])
);

export const SCENE_LAYER_SELECTOR = SCENE_LAYER_SPECS.map(([, tag]) => tag).join(',');

export function getSceneLayerSpec(tag: string) {
  return specsByTag.get(tag);
}

function createSpec(kind: SceneLayerKind, tag: string) {
  if (kind === 'body' || kind === 'polygon' || kind === 'mesh')
    return { kind, tag, family: 'mesh', markerInstances: true } as const;
  if (kind === 'line' || kind === 'point' || kind === 'triangle')
    return { kind, tag, family: 'stream', markerInstances: false } as const;
  return kind === 'marker'
    ? ({ kind, tag, family: kind, markerInstances: true } as const)
    : ({ kind, tag, family: kind, markerInstances: false } as const);
}

/** Direct mesh children compile into their body instead of rendering as separate layers. */
export function isSceneBodyPart(element: Element): boolean {
  return element.localName === SCENE_MESH_TAG && element.parentElement?.localName === SCENE_BODY_TAG;
}
