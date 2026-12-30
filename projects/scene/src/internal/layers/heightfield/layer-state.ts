// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { AlphaSummary } from '../../color/alpha.js';
import type { CSSColor } from '../../color/color.js';
import type { RGBA } from '../../color/types.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import type { PreparedGridSampler } from '../../math/grid-sampling.js';
import { tryCaptureSnapshot } from '../../rendering/capture.js';
import { Registration } from '../../structures/registration.js';
import { createConstructedMeshRenderData, type MeshRenderData } from '../mesh/render-data.js';
import { surfaceColor, type SurfaceColorState, surfaceControls, type SurfaceState } from '../surface.js';
import { captureHeightfieldGrid, type CapturedHeightfieldGrid } from './compile.js';
import { mergeRegions, publishSamples, type HeightfieldChange } from './publication.js';
import { prepareHeightfieldSampler } from './query.js';
import { hasSameHeightfieldTopology } from './topology.js';
import type { HeightfieldGrid, HeightfieldRegion } from './types.js';

interface GridSnapshot extends CapturedHeightfieldGrid {
  alphaSummary: AlphaSummary;
  change?: HeightfieldChange;
  readonly sampler: PreparedGridSampler;
  sampleVersion: number;
}

interface HeightfieldState extends SurfaceState, SurfaceColorState {
  childError: boolean;
  grid: GridSnapshot | 'invalid' | null;
  topologyVersion: number;
}

const DEFAULT_COLOR: CSSColor = {
  rgba: [128 / 255, 128 / 255, 128 / 255, 1],
  source: '#808080'
};
const states = new Registration<HTMLElement, HeightfieldState>('Element is not a registered scene heightfield.');

export const heightfieldLayers = {
  register(layer: HTMLElement, color: RGBA = DEFAULT_COLOR.rgba): void {
    states.set(layer, {
      childError: false,
      color,
      grid: null,
      shading: 'lit',
      topologyVersion: 0,
      version: 0
    });
  },

  ...surfaceControls(states, validateChildren),

  /** Store a private grid snapshot, compiling it into renderer-owned geometry. */
  setGrid(layer: HTMLElement, value: unknown): void {
    const state = states.require(layer);
    const capture = value === null ? null : (tryCaptureSnapshot(value, captureHeightfieldGrid).snapshot ?? 'invalid');
    installGrid(layer, state, capture);
  },

  /** Publishes a complete validated snapshot without scanning the samples again. */
  applyCapturedGrid(layer: HTMLElement, capture: CapturedHeightfieldGrid): void {
    installGrid(layer, states.require(layer), capture);
  },

  publish(layer: HTMLElement, producer: HeightfieldGrid | null, selection?: HeightfieldRegion): void {
    const state = states.require(layer);
    const snapshot = acceptedGrid(state);
    if (!snapshot || !producer)
      throw new DOMException('Assign a valid grid and await loadComplete first.', 'InvalidStateError');
    const published = publishSamples(snapshot, producer, selection);
    snapshot.alphaSummary = published.alphaSummary;
    snapshot.change = {
      baseVersion: snapshot.change?.baseVersion ?? snapshot.sampleVersion,
      region: mergeRegions(snapshot.change?.region, published.region)
    };
    snapshot.sampleVersion += 1;
    publishGridChange(layer, state);
  },

  ...surfaceColor(states, DEFAULT_COLOR),

  getSampler(layer: HTMLElement): PreparedGridSampler | null {
    return acceptedGrid(states.require(layer))?.sampler ?? null;
  },

  ...states.readers(createHeightfieldRenderData)
};

function installGrid(
  layer: HTMLElement,
  state: HeightfieldState,
  capture: CapturedHeightfieldGrid | 'invalid' | null
): void {
  if (capture && capture !== 'invalid') {
    const sampler = prepareHeightfieldSampler(capture.grid);
    if (!hasSameHeightfieldTopology(acceptedGrid(state)?.grid, capture.grid)) state.topologyVersion += 1;
    state.grid = { ...capture, sampleVersion: 0, sampler };
  } else state.grid = capture;
  publishGridChange(layer, state);
}

function acceptedGrid(state: HeightfieldState): GridSnapshot | null {
  return state.grid === 'invalid' ? null : state.grid;
}

function publishGridChange(layer: HTMLElement, state: HeightfieldState): void {
  state.version += 1;
  reportError(layer, 'heightfield-grid', state.grid === 'invalid' && 'Heightfield grid is invalid.');
  notifyOwningScene(layer);
}

function createHeightfieldRenderData(layer: HTMLElement, mode: 'read' | 'take'): MeshRenderData {
  const state = states.require(layer);
  const snapshot = acceptedGrid(state);
  const data = createConstructedMeshRenderData({
    alphaSummary: snapshot?.alphaSummary,
    color: state.color,
    shading: state.shading,
    geometryError: state.grid === 'invalid' || state.childError,
    heightfield: snapshot
      ? {
          ...snapshot.grid,
          sampleVersion: snapshot.sampleVersion,
          change: snapshot.change
        }
      : undefined,
    identityInstance: true,
    topologyVersion: state.topologyVersion,
    version: state.version
  });
  if (snapshot && mode === 'take') snapshot.change = undefined;
  return data;
}

function validateChildren(layer: HTMLElement, state: HeightfieldState): void {
  const childError = layer.children.length > 0;
  if (state.childError !== childError) {
    state.version += 1;
    notifyOwningScene(layer);
  }
  state.childError = childError;
  reportError(layer, 'layer-child', childError && 'Heightfield layers do not allow element children.');
}
