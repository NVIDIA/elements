// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CSSColor } from '../../color/color.js';
import type { RGBA } from '../../color/types.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { tryCaptureSnapshot } from '../../rendering/capture.js';
import { Registration } from '../../structures/registration.js';
import { markerLayers } from '../markers/layer-state.js';
import { EMPTY_MESH_GEOMETRY, hasSameMeshTopology, type MeshGeometryInput } from '../mesh/geometry.js';
import { createConstructedMeshRenderData, type MeshRenderData } from '../mesh/render-data.js';
import { surfaceColor, type SurfaceColorState } from '../surface.js';
import { compilePolygon } from './compile.js';

interface PolygonState extends SurfaceColorState {
  compiled: MeshGeometryInput | null;
  topologyVersion: number;
}

const DEFAULT_COLOR: CSSColor = { rgba: [1, 1, 1, 1], source: '#ffffff' };
const states = new Registration<HTMLElement, PolygonState>('Element is not a registered scene polygon.');

export const polygonLayers = {
  register(layer: HTMLElement, color: RGBA = DEFAULT_COLOR.rgba): void {
    states.set(layer, {
      color,
      compiled: EMPTY_MESH_GEOMETRY,
      topologyVersion: 0,
      version: 0
    });
  },

  /** Snapshot and compile one geometry assignment before returning to author code. */
  setGeometry(layer: HTMLElement, value: unknown): void {
    const state = states.require(layer);
    const previous = state.compiled ?? EMPTY_MESH_GEOMETRY;
    state.version += 1;
    state.compiled = capturePolygon(value);
    if (!hasSameMeshTopology(previous, state.compiled ?? EMPTY_MESH_GEOMETRY)) state.topologyVersion += 1;
    reportError(layer, 'polygon-geometry', state.compiled === null && 'Polygon geometry is invalid.');
    notifyOwningScene(layer);
  },

  ...surfaceColor(states, DEFAULT_COLOR),

  ...states.readers(captureRenderData)
};

function capturePolygon(value: unknown): MeshGeometryInput | null {
  if (value === null || value === undefined) return EMPTY_MESH_GEOMETRY;
  const { snapshot } = tryCaptureSnapshot(value, compilePolygon, { onLimit: 'invalid' });
  if (!snapshot) return null;
  const { positions, normals, indices } = snapshot;
  return { ...EMPTY_MESH_GEOMETRY, positions, normals, indices };
}

function captureRenderData(layer: HTMLElement): MeshRenderData {
  const state = states.require(layer);
  return createConstructedMeshRenderData({
    geometry: state.compiled ?? undefined,
    color: state.color,
    geometryError: state.compiled === null,
    identityInstance: markerLayers.hasImplicitInstance(layer),
    shading: markerLayers.getShading(layer),
    topologyVersion: state.topologyVersion,
    version: state.version
  });
}
