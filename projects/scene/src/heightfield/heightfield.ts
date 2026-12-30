// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { nothing } from 'lit';
import { property } from 'lit/decorators/property.js';

import { reportError } from '../internal/diagnostics/reporter.service.js';
import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { featureId } from '../internal/interaction/element-feature-id.js';
import { sceneInteractive, registerInteractiveLayer } from '../internal/interaction/layer-state.js';
import type { SceneInteractionTarget } from '../internal/interaction/target.js';
import { prepareHeightfieldCapture } from '../internal/layers/heightfield/compile.js';
import { heightfieldLayers } from '../internal/layers/heightfield/layer-state.js';
import { drape } from '../internal/layers/heightfield/query.js';
import type { HeightfieldGrid, HeightfieldRegion } from '../internal/layers/heightfield/types.js';
import { FramedElement } from '../internal/layers/layer-element.js';
import type { Vec3 } from '../internal/math/types.js';
import { SnapshotCapture, SynchronousCaptureLimitError } from '../internal/rendering/capture.js';
import { normalizeShading, type SceneShading } from '../internal/rendering/lighting.js';

/**
 * @element nve-scene-heightfield
 * @description Renders smooth terrain from a uniform elevation grid in frame-local coordinates. Query the continuous bilinear field
 * or the visible mesh, which uses two planar triangles per grid cell.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/heightfield
 * @event {SceneClick} nve-scene-click - Dispatched when pointer activation resolves to this layer.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched when the pointer enters this layer.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched when the pointer leaves this layer.
 * @stable false
 */
export class SceneHeightfield extends FramedElement implements SceneInteractionTarget {
  /**
   * Selects lit shading for relief or unlit shading for data colors independent of slope.
   * Defaults to lit. Invalid values restore lit shading. Changes preserve samples, tint, opacity, and picking.
   */
  @property({ type: String })
  get shading(): SceneShading {
    return heightfieldLayers.getShading(this);
  }

  set shading(value: SceneShading) {
    heightfieldLayers.setShading(this, normalizeShading(value));
  }

  static styles = createSceneHostStyles();
  static readonly metadata = { tag: 'nve-scene-heightfield', version: '0.0.0' };

  #grid: HeightfieldGrid | null = null;
  readonly #capture = new SnapshotCapture(error =>
    reportError(this, 'heightfield-grid', error instanceof Error ? error.message : String(error))
  );

  /** Stable application identity returned when picking this heightfield. */
  @property({ attribute: 'feature-id', converter: featureId.converter })
  @featureId.accessor()
  accessor featureId!: number | undefined;

  /** Enables automatic pointer hit testing and routed interaction events for this layer. */
  @property({ type: Boolean })
  @sceneInteractive()
  accessor interactive!: boolean;

  /**
   * The uniformly spaced elevation data to capture, or null to render nothing.
   * Keep input unchanged until loadComplete settles. Large captures yield between bounded
   * tasks and retain accepted terrain and queries until success. Call publish() to update samples.
   */
  @property({ attribute: false })
  get grid(): HeightfieldGrid | null {
    return this.#grid;
  }

  set grid(value: HeightfieldGrid | null) {
    const previous = this.#grid;
    try {
      heightfieldLayers.setGrid(this, value);
    } catch (error) {
      if (value === null || !(error instanceof SynchronousCaptureLimitError)) throw error;
      void this.#prepareGrid(value);
      return;
    }
    this.#capture.cancel();
    this.#grid = value;
    this.requestUpdate('grid', previous);
  }

  /**
   * Copies heights and optional colors from the accepted grid before returning. Omit the
   * rectangle to update all samples. Use zero-based column and row indices with positive
   * integer width and height. Invalid edits throw and preserve the last accepted samples.
   * A successful publication supersedes a pending grid replacement.
   */
  publish(region?: HeightfieldRegion): void {
    heightfieldLayers.publish(this, this.#grid, region);
    this.#capture.cancel();
  }

  /** Resolves after current grid capture; rejects pending capture failures or cancellation. */
  get loadComplete(): Promise<void> {
    return this.#capture.complete;
  }

  #prepareGrid(value: HeightfieldGrid): Promise<void> {
    return this.#capture.run(async context => {
      const captured = await prepareHeightfieldCapture(value, context);
      if (!captured || !context.isCurrent()) return;
      const previous = this.#grid;
      heightfieldLayers.applyCapturedGrid(this, captured);
      this.#grid = value;
      this.requestUpdate('grid', previous);
    });
  }

  /** CSS base color multiplied by optional per-sample colors. */
  @property({ converter: heightfieldLayers.colorConverter })
  @heightfieldLayers.colorAccessor()
  accessor color!: string;

  constructor() {
    super();
    registerInteractiveLayer(this);
    featureId.register(this);
    heightfieldLayers.register(this);
  }

  render() {
    return nothing;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    heightfieldLayers.connect(this);
  }

  override disconnectedCallback(): void {
    this.#capture.cancel();
    heightfieldLayers.disconnect(this);
    super.disconnectedCallback();
  }

  /** Returns bilinear elevation at frame-local XY, including grid origin and spacing, or undefined outside the grid. */
  heightAt(x: number, y: number): number | undefined {
    return heightfieldLayers.getSampler(this)?.heightAt(x, y);
  }

  /** Returns the continuous bilinear field's unit normal at frame-local XY, or undefined outside the grid. */
  normalAt(x: number, y: number): Vec3 | undefined {
    return heightfieldLayers.getSampler(this)?.normalAt(x, y);
  }

  /** Returns bilinear field inclination from horizontal in radians at frame-local XY, or undefined outside the grid. */
  slopeAt(x: number, y: number): number | undefined {
    return heightfieldLayers.getSampler(this)?.slopeAt(x, y);
  }

  /**
   * Returns rendered triangle elevation at frame-local XY, or undefined outside the grid.
   * The cell diagonal runs from top-right to bottom-left; points on it use the triangle
   * containing top-left. Outer-edge queries use the adjacent interior cell.
   */
  surfaceHeightAt(x: number, y: number): number | undefined {
    return heightfieldLayers.getSampler(this)?.heightAt(x, y, 'triangle');
  }

  /**
   * Returns the rendered face's unit normal at frame-local XY, or undefined outside the
   * grid. Geometric face normals can change abruptly across cell edges and diagonals.
   */
  surfaceNormalAt(x: number, y: number): Vec3 | undefined {
    return heightfieldLayers.getSampler(this)?.normalAt(x, y, 'triangle');
  }

  /**
   * Returns rendered face inclination from horizontal in radians at frame-local XY,
   * or undefined outside the grid. Slopes can change abruptly across edges and diagonals.
   */
  surfaceSlopeAt(x: number, y: number): number | undefined {
    return heightfieldLayers.getSampler(this)?.slopeAt(x, y, 'triangle');
  }

  /**
   * Copies XYZ triples, replacing only in-bounds Z values with bilinear elevation plus
   * lift (default zero). Coordinates include grid origin and spacing; input remains unchanged.
   */
  drape(points: Float32Array, lift?: number): Float32Array {
    return drape(heightfieldLayers.getSampler(this), points, { lift });
  }

  /**
   * Copies XYZ triples onto the visible triangle surface plus lift (default zero).
   * Only in-bounds Z values change; out-of-grid triples and the producer array remain unchanged.
   */
  drapeToSurface(points: Float32Array, lift?: number): Float32Array {
    return drape(heightfieldLayers.getSampler(this), points, { lift, interpolation: 'triangle' });
  }
}
