// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EMPTY_ALPHA_SUMMARY, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import { sameRGBA } from '../../color/rgba.js';
import type { RGBA } from '../../color/types.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { HEIGHTFIELD_GRID, LAYER_CHILD } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import type { PreparedGridSampler } from '../../math/grid-sampling.js';
import { assertSynchronousCapture, SynchronousCaptureLimitError } from '../../rendering/capture.js';
import type { SceneShading } from '../../rendering/lighting.js';
import { createConstructedMeshRenderData, type MeshRenderData } from '../mesh/render-data.js';
import { readHeightfieldGrid, type CapturedHeightfieldGrid } from './capture.js';
import { validateHeightfieldHeights } from './compile.js';
import { mergeRegions, publishSamples, type HeightfieldChange } from './publication.js';
import { prepareHeightfieldSampler } from './query.js';
import { getHeightfieldTopology, hasSameHeightfieldTopology, type HeightfieldTopology } from './topology.js';
import type { HeightfieldGrid, HeightfieldRegion } from './types.js';

interface HeightfieldState {
  alphaSummary: AlphaSummary;
  childError: boolean;
  color: RGBA;
  grid: HeightfieldGrid | null;
  gridError: boolean;
  observer?: MutationObserver;
  shading: SceneShading;
  sampleVersion: number;
  change?: HeightfieldChange;
  sampler: PreparedGridSampler | null;
  topology: HeightfieldTopology | null;
  topologyVersion: number;
  version: number;
}

const states = new WeakMap<HTMLElement, HeightfieldState>();

export function registerHeightfieldLayer(layer: HTMLElement, color: RGBA): void {
  states.set(layer, {
    alphaSummary: EMPTY_ALPHA_SUMMARY,
    childError: false,
    color,
    grid: null,
    gridError: false,
    shading: 'lit',
    sampleVersion: 0,
    sampler: null,
    topology: null,
    topologyVersion: 0,
    version: 0
  });
}

export function connectHeightfieldLayer(layer: HTMLElement): void {
  const state = getState(layer);
  state.observer = new MutationObserver(() => validateChildren(layer, state));
  state.observer.observe(layer, { childList: true });
  validateChildren(layer, state);
}

export function disconnectHeightfieldLayer(layer: HTMLElement): void {
  const state = getState(layer);
  state.observer?.disconnect();
  state.observer = undefined;
}

/** Store a private grid snapshot, compiling it into renderer-owned geometry. */
export function setHeightfieldLayerGrid(layer: HTMLElement, value: unknown): void {
  const state = getState(layer);
  if (value === null) {
    state.version += 1;
    clearGrid(state);
    updateGridEpisode(layer, state);
    notifyOwningScene(layer);
    return;
  }
  compileGrid(state, value);
  state.version += 1;
  updateGridEpisode(layer, state);
  notifyOwningScene(layer);
}

function clearGrid(state: HeightfieldState): void {
  state.alphaSummary = EMPTY_ALPHA_SUMMARY;
  state.change = undefined;
  state.grid = null;
  state.sampler = null;
  state.gridError = false;
  state.topology = null;
}

function compileGrid(state: HeightfieldState, value: unknown): void {
  try {
    const grid = snapshotGrid(value);
    validateHeightfieldHeights(grid.heights);
    installGrid(state, { grid, alphaSummary: summarizeRGBAAlpha(grid.colors ?? null) });
  } catch (error) {
    if (error instanceof SynchronousCaptureLimitError) throw error;
    clearGrid(state);
    state.gridError = true;
  }
}

/** Publishes a complete validated snapshot without scanning the samples again. */
export function applyCapturedHeightfieldGrid(layer: HTMLElement, capture: CapturedHeightfieldGrid): void {
  const state = getState(layer);
  installGrid(state, capture);
  state.version += 1;
  updateGridEpisode(layer, state);
  notifyOwningScene(layer);
}

function installGrid(state: HeightfieldState, { grid, alphaSummary }: CapturedHeightfieldGrid): void {
  const topology = getHeightfieldTopology(grid);
  state.sampler = prepareHeightfieldSampler(grid);
  state.alphaSummary = alphaSummary;
  if (!hasSameHeightfieldTopology(state.topology, topology)) state.topologyVersion += 1;
  state.topology = topology;
  state.change = undefined;
  state.sampleVersion = 0;
  state.grid = grid;
  state.gridError = false;
}

export function publishHeightfieldLayer(
  layer: HTMLElement,
  producer: HeightfieldGrid | null,
  selection?: HeightfieldRegion
): void {
  const state = getState(layer);
  const { grid, alphaSummary, change } = state;
  if (!grid || !producer)
    throw new DOMException('Assign a valid grid and await loadComplete first.', 'InvalidStateError');
  const published = publishSamples({ grid, alphaSummary }, producer, selection);
  state.alphaSummary = published.alphaSummary;
  state.change = {
    baseVersion: change?.baseVersion ?? state.sampleVersion,
    region: mergeRegions(change?.region, published.region)
  };
  state.sampleVersion += 1;
  state.version += 1;
  updateGridEpisode(layer, state);
  notifyOwningScene(layer);
}

function updateGridEpisode(layer: HTMLElement, state: HeightfieldState): void {
  diagnosticReporterService.update({
    element: layer,
    code: HEIGHTFIELD_GRID,
    active: state.gridError,
    message: 'Heightfield grid is invalid.',
    severity: 'error'
  });
}

export function getHeightfieldShading(layer: HTMLElement): SceneShading {
  return getState(layer).shading;
}

export function setHeightfieldShading(layer: HTMLElement, shading: SceneShading): void {
  const state = getState(layer);
  if (state.shading === shading) return;
  state.shading = shading;
  notifyOwningScene(layer);
}

export function setHeightfieldLayerColor(layer: HTMLElement, color: RGBA): void {
  const state = getState(layer);
  if (sameRGBA(state.color, color)) return;
  state.color = color;
  state.version += 1;
  notifyOwningScene(layer);
}

export function getHeightfieldLayerSampler(layer: HTMLElement): PreparedGridSampler | null {
  return getState(layer).sampler;
}

export function isHeightfieldLayerRegistered(layer: HTMLElement): boolean {
  return states.has(layer);
}

export function takeHeightfieldLayerRenderData(layer: HTMLElement): MeshRenderData {
  const data = getHeightfieldLayerRenderData(layer);
  getState(layer).change = undefined;
  return data;
}

/** Bounds queries must leave pending uploads available for the renderer. */
export function getHeightfieldLayerRenderData(layer: HTMLElement): MeshRenderData {
  const state = getState(layer);
  const grid = state.grid;
  return createConstructedMeshRenderData({
    alphaSummary: state.alphaSummary,
    color: state.color,
    shading: state.shading,
    colors: null,
    geometryError: state.gridError || state.childError,
    ...(grid
      ? {
          heightfield: {
            colors: grid.colors ?? null,
            columns: grid.columns,
            sampleVersion: state.sampleVersion,
            change: state.change,
            heights: grid.heights,
            origin: grid.origin ?? [0, 0],
            rows: grid.rows,
            spacing: grid.spacing
          }
        }
      : {}),
    identityInstance: true,
    indices: null,
    normals: null,
    positions: null,
    texture: null,
    topologyVersion: state.topologyVersion,
    uvs: null,
    version: state.version
  });
}

function getState(layer: HTMLElement): HeightfieldState {
  const state = states.get(layer);
  if (!state) throw new TypeError('Element is not a registered scene heightfield.');
  return state;
}

function validateChildren(layer: HTMLElement, state: HeightfieldState): void {
  const childError = layer.children.length > 0;
  if (state.childError !== childError) {
    state.version += 1;
    notifyOwningScene(layer);
  }
  state.childError = childError;
  diagnosticReporterService.update({
    element: layer,
    code: LAYER_CHILD,
    active: childError,
    message: 'Heightfield layers do not allow element children.',
    severity: 'error'
  });
}

function snapshotGrid(value: unknown): HeightfieldGrid {
  const grid = readHeightfieldGrid(value);
  assertSynchronousCapture(grid.heights.length + (grid.colors?.length ?? 0), 'grid');
  return {
    ...grid,
    heights: new Float32Array(grid.heights),
    ...(grid.colors ? { colors: new Uint8Array(grid.colors) } : {})
  };
}
