// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { isInteractiveLayer } from '../../interaction/target.js';
import { getGridlinesStyleSampler } from '../../layers/gridlines.js';
import { SCENE_LAYER_SELECTOR } from '../../layers/registry.js';
import type { PreciseMat4 } from '../../math/types.js';
import { withOpacity, type SceneRenderItem } from '../../rendering/render-items.js';
import { updateFrameRegistry } from '../frame/registry.js';
import {
  FrameEvaluation,
  FRAME_SELECTOR,
  getFrameReference,
  hasSceneFrameReferences,
  resolveSceneFrameReferences,
  isFrameStateRegistered
} from '../frame/state.js';
import { refreshSceneJoints } from '../joint/state.js';
import {
  createSceneLayerRenderItem,
  isTechnicallyPickableLayer,
  resolveSceneLayer,
  type SceneLayerRecord
} from './layer-record.js';

export class SceneContent {
  #compositionDirty = true;
  #frames: HTMLElement[] = [];
  #joints: HTMLElement[] = [];
  #scoped = false;
  readonly #host: HTMLElement;
  readonly #pendingLayerIndexes = new Map<HTMLElement, number>();
  #layerRecords: SceneLayerRecord[] = [];
  readonly #styleSamplers: (() => void)[] = [];

  constructor(host: HTMLElement) {
    this.#host = host;
  }

  ownsNode(node: Node): boolean {
    const element = node instanceof Element ? node : node.parentElement;
    return element?.closest('nve-scene') === this.#host;
  }

  hasInteractiveTargets(): boolean {
    const frames = new FrameEvaluation(this.#host);
    return this.#layerRecords.some(
      record =>
        isInteractiveLayer(record.layer) &&
        frames.isVisible(record.layer) &&
        frames.isValid(record.layer) &&
        frames.getOpacity(record.layer) > 0 &&
        isTechnicallyPickableLayer(record)
    );
  }

  refresh(): void {
    this.#frames = [...this.#host.querySelectorAll<HTMLElement>(FRAME_SELECTOR)].filter(
      frame => frame.closest('nve-scene') === this.#host
    );
    this.#joints = this.#frames.filter(frame => frame.localName === 'nve-scene-joint');
    this.#scoped = this.#frames.some(frame => frame.localName === 'nve-scene-model');
    this.#pendingLayerIndexes.clear();
    this.#layerRecords = [];
    this.#styleSamplers.length = 0;
    for (const layer of this.#host.querySelectorAll<HTMLElement>(SCENE_LAYER_SELECTOR)) {
      if (layer.closest('nve-scene') !== this.#host) continue;
      const record = resolveSceneLayer(layer);
      if (!record) continue;
      if (record.status === 'pending') this.#pendingLayerIndexes.set(layer, this.#layerRecords.length);
      else this.#addStyleSampler(layer);
      this.#layerRecords.push(record);
    }
    this.#compositionDirty = true;
  }

  resolvePendingLayer(layer: HTMLElement): void {
    const index = this.#pendingLayerIndexes.get(layer);
    if (index === undefined) return;
    const record = resolveSceneLayer(layer);
    if (record?.status !== 'registered') return;
    this.#layerRecords[index] = record;
    this.#pendingLayerIndexes.delete(layer);
    this.#addStyleSampler(layer);
  }

  /** Samples only style-driven layers so inherited theme and stylesheet edits can request a render. */
  sampleStyles(): void {
    for (const sample of this.#styleSamplers) sample();
  }

  get hasStyleSamplers(): boolean {
    return this.#styleSamplers.length > 0;
  }

  #addStyleSampler(layer: HTMLElement): void {
    const sample = getGridlinesStyleSampler(layer);
    if (sample) this.#styleSamplers.push(sample);
  }

  /** Defers name, joint, and reference resolution to the next render. */
  invalidateComposition(): void {
    this.#compositionDirty = true;
  }

  /** Keeps CPU references usable even before a GPU renderer becomes available. */
  resolveReferences(): void {
    this.#compositionDirty = true;
    if (
      this.#joints.length > 0 ||
      this.#scoped ||
      hasSceneFrameReferences(this.#host) ||
      this.#frames.some(frame => getFrameReference(frame)?.trim()) ||
      this.#layerRecords.some(record => getFrameReference(record.layer)?.trim())
    )
      this.resolveFrames();
  }

  /** Poses never change names, references, or connections, so animation frames skip resolution. */
  resolveFrames(): void {
    if (!this.#compositionDirty) return;
    // Clear first so invalidations raised while resolving schedule one more pass.
    this.#compositionDirty = false;
    try {
      this.#updateNamedFrames();
    } catch (error) {
      this.#compositionDirty = true;
      throw error;
    }
  }

  /** Wait only for geometry that can contribute to this scene, including referenced frames. */
  async waitForGeometry(): Promise<void> {
    this.resolveFrames();
    const frames = new FrameEvaluation(this.#host);
    const loads = [];
    for (const { layer, status } of this.#layerRecords) {
      if (status === 'registered' && 'loadComplete' in layer && frames.isVisible(layer) && frames.isValid(layer)) {
        loads.push(layer.loadComplete);
      }
    }
    await Promise.all(loads);
  }

  prepareRenderFrame(): { items: SceneRenderItem[]; frameTransforms?: WeakMap<HTMLElement, PreciseMat4> } {
    const frames = new FrameEvaluation(this.#host);
    const items = this.compileRenderItems(frames);
    if (this.#frames.length === 0) return { items };
    const frameTransforms = new WeakMap<HTMLElement, PreciseMat4>();
    for (const frame of this.#frames) {
      if (!frames.isVisible(frame)) continue;
      const matrix = frames.getWorldMatrix(frame);
      if (matrix) frameTransforms.set(frame, matrix);
    }
    return { items, frameTransforms };
  }

  compileRenderItems(frames = new FrameEvaluation(this.#host)): SceneRenderItem[] {
    const items: SceneRenderItem[] = [];
    for (const record of this.#layerRecords) {
      if (record.status === 'pending' || !frames.isVisible(record.layer)) continue;
      const frameMatrix = frames.getWorldMatrix(record.layer);
      if (!frameMatrix) continue;
      const item = createSceneLayerRenderItem(record, frameMatrix);
      if (item) items.push(withOpacity(item, frames.getOpacity(record.layer)));
    }
    return items;
  }

  #updateNamedFrames(): void {
    const layers = this.#layerRecords.map(record => record.layer);
    const referrers = [...this.#frames, ...layers];
    if (this.#scoped) {
      for (const camera of this.#host.querySelectorAll<HTMLElement>('nve-scene-camera')) {
        if (camera.closest('nve-scene') === this.#host) referrers.push(camera);
      }
    }
    updateFrameRegistry(this.#host, this.#frames.filter(isFrameStateRegistered), referrers);
    if (this.#joints.length) refreshSceneJoints(this.#host, this.#joints);
    resolveSceneFrameReferences(
      this.#host,
      this.#frames,
      this.#layerRecords.map(record => record.layer)
    );
  }
}
