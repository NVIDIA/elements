// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators/property.js';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { getLocalOpacity, opacityConverter, setLocalOpacity } from '../internal/composition/frame/opacity.js';
import { getWorldPoint, getLocalPoint } from '../internal/composition/frame/points.js';
import { validateFrameName } from '../internal/composition/frame/registry.js';
import { getFrameReference, setFrameReference } from '../internal/composition/frame/state.js';
import {
  clearFrameTransform,
  getFramePose,
  getFrameWorldMatrix,
  invalidateFrameTransform,
  registerFrameState,
  setFrameTransform,
  notifyFrameStateChange
} from '../internal/composition/frame/state.js';
import { FRAME_TRANSFORM } from '../internal/diagnostics/errors.js';
import { diagnosticReporterService } from '../internal/diagnostics/reporter.service.js';
import { isFiniteQuaternion, toFiniteVec3 } from '../internal/math/tuples.js';
import type { Quaternion, ScenePose, Vec3 } from '../internal/math/types.js';
import styles from '../internal/dom/host.css?inline';

/**
 * @element nve-scene-frame
 * @description Groups scene content under a rigid transform with translation and orientation. Frames inherit a transform from DOM ancestry
 * or a named parent and default to the identity transform.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/frame
 * @event {SceneErrorDetail} nve-scene-error - Dispatched when the frame reports an invalid transform.
 * @slot - Contains nested frames and renderable scene elements.
 * @stable false
 */
export class SceneFrame extends LitElement {
  /**
   * Multiplies source alpha along the resolved frame chain. Defaults to 1.
   * Finite values clamp to [0, 1]. Invalid values restore 1. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  get opacity(): number {
    return getLocalOpacity(this);
  }

  set opacity(value: number) {
    setLocalOpacity(this, value);
  }

  /**
   * Named transform parent for position and orientation; omission uses DOM
   * ancestry. Lookup searches the nearest model scope then outward; arm/tcp qualifies a
   * model member. Missing, ambiguous, cross-scene, or cyclic targets report frame-unresolved
   * and invalidate this chain. Removal never reparents to the origin. Hidden or invalid
   * resolved ancestors suppress content.
   */
  @property({ type: String })
  get frame(): string | null {
    return getFrameReference(this);
  }

  set frame(value: string | null) {
    setFrameReference(this, value);
  }

  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-scene-frame',
    version: '0.0.0'
  };

  /**
   * Trimmed identifier in the nearest model scope, or the scene outside a model. A bare
   * name containing `/` reports frame-name and invalidates this chain. Duplicate names
   * report frame-name-duplicate and exclude every occurrence from named lookup; valid
   * DOM-nested children still render. Renaming or removing duplicates restores lookup.
   */
  @property({ type: String }) name: string | null = null;

  /**
   * Parent-local translation in XYZ meters. Null places this frame at its parent's origin. Assignment applies
   * synchronously, so the next query sees it. Invalid input reports frame-transform and
   * suppresses this chain without substituting identity; a valid assignment recovers it.
   */
  @property({ type: Array })
  get position(): Vec3 | null {
    return this.#position;
  }

  set position(value: Vec3 | null) {
    this.#position = value ?? null;
    this.#applyTransform();
  }

  #position: Vec3 | null = null;

  /**
   * Parent-from-local XYZW quaternion. Null uses the identity rotation. Assignment applies
   * synchronously and normalizes finite, nonzero values. Invalid input reports
   * frame-transform and suppresses this chain until a valid assignment.
   */
  @property({ type: Array })
  get orientation(): Quaternion | null {
    return this.#orientation;
  }

  set orientation(value: Quaternion | null) {
    this.#orientation = value ?? null;
    this.#applyTransform();
  }

  #orientation: Quaternion | null = null;

  constructor() {
    super();
    registerFrameState(this);
  }

  /**
   * Gets a defensive copy of the effective local pose. Each assignment to position or orientation
   * takes effect immediately. Reading pose between two assignments returns the new value of the
   * first field and the current value of the other. Throws InvalidStateError while this frame is invalid.
   */
  get pose(): ScenePose {
    return getFramePose(this);
  }

  /**
   * Returns an independent column-major Float32Array world matrix for the current chain.
   * Throws InvalidStateError if this frame or an ancestor is invalid. Float32 conversion
   * can round small offsets at large world origins; use point conversions for precise CPU results.
   * This method accepts no timestamp and does not query transform history.
   */
  getWorldMatrix(): Float32Array {
    if (arguments.length > 0) {
      throw new TypeError('World matrix resolution does not accept a time.');
    }
    return getFrameWorldMatrix(this);
  }

  /**
   * Converts a frame-local point through the current effective ancestor chain.
   * Returns a fresh immutable XYZ tuple, or null for invalid input, a disconnected frame,
   * a frame outside a Scene, or an invalid chain. Uses precise current CPU transforms,
   * independently of the public Float32 matrix and any earlier pick snapshot.
   */
  getWorldPoint(localPoint: Readonly<Vec3>): Readonly<Vec3> | null {
    return getWorldPoint(this, localPoint);
  }

  /** Converts a world point into this frame's coordinates; returns null for a disconnected or invalid frame. */
  getLocalPoint(worldPoint: Readonly<Vec3>): Readonly<Vec3> | null {
    return getLocalPoint(this, worldPoint);
  }

  render(): TemplateResult<1> {
    return html`<slot></slot>`;
  }

  protected override updated(changedProperties: PropertyValues<this>): void {
    if (changedProperties.has('name')) {
      validateFrameName(this);
      notifyFrameStateChange(this);
    }
  }

  #applyTransform(): void {
    const unauthored = this.#position === null && this.#orientation === null;
    const position = this.#position === null ? ([0, 0, 0] as Vec3) : toFiniteVec3(this.#position);
    const orientation = this.#orientation === null ? ([0, 0, 0, 1] as Quaternion) : toQuaternion(this.#orientation);
    const valid = position !== null && orientation !== null;
    if (unauthored) clearFrameTransform(this);
    else if (valid) setFrameTransform(this, { position, orientation });
    else invalidateFrameTransform(this);
    diagnosticReporterService.update({
      active: !valid,
      code: FRAME_TRANSFORM,
      element: this,
      message: 'Scene frame position and orientation must contain finite values and a nonzero quaternion.',
      severity: 'error'
    });
  }
}

function toQuaternion(value: unknown): Quaternion | null {
  return !isFiniteQuaternion(value) || Math.hypot(...value) === 0 ? null : [value[0], value[1], value[2], value[3]];
}
