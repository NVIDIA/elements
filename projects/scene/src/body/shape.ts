// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import type { SceneColor } from '../internal/color/types.js';
import { notifyOwningBodyPart } from '../internal/layers/body/part-notifications.js';
import type { ScenePrimitiveType } from '../internal/math/primitive-geometry.js';
import type { Quaternion, Vec3 } from '../internal/math/types.js';
import { PartProperties } from './part-properties.js';
import styles from '../internal/dom/host.css?inline';

/**
 * @element nve-scene-shape
 * @description One inert primitive declaration inside a scene body.
 * Only direct nve-scene-body children contribute geometry. Shapes share the body's
 * picking identity, tint, and instance placements; they are not independent render layers.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/body
 */
export class SceneShape extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = { tag: 'nve-scene-shape', version: '0.0.0' };

  /** Unit primitive type, default cube. Matches type in a body geometry node. */
  @property({ type: String, noAccessor: true })
  get type(): ScenePrimitiveType {
    return this.#part.values.type;
  }

  set type(value: ScenePrimitiveType) {
    if (this.#part.set('type', value)) notifyOwningBodyPart(this);
  }

  /** body-local translation in x y z order. */
  @property({ type: Array, noAccessor: true })
  get position(): Vec3 {
    return this.#part.values.position;
  }

  set position(value: Vec3 | null) {
    if (this.#part.set('position', value ?? [0, 0, 0])) notifyOwningBodyPart(this);
  }

  /** Body-local orientation as an x y z w quaternion; null uses identity. */
  @property({ type: Array, noAccessor: true })
  get orientation(): Quaternion | null {
    return this.#part.values.orientation;
  }

  set orientation(value: Quaternion | null) {
    if (this.#part.set('orientation', value ?? null)) notifyOwningBodyPart(this);
  }

  /** Nonzero body-local scale in x y z order. */
  @property({ type: Array, noAccessor: true })
  get scale(): Vec3 {
    return this.#part.values.scale;
  }

  set scale(value: Vec3 | null) {
    if (this.#part.set('scale', value ?? [1, 1, 1])) notifyOwningBodyPart(this);
  }

  /** CSS shape color. */
  @property({ type: String, noAccessor: true })
  get color(): SceneColor {
    return this.#part.values.color;
  }

  set color(value: SceneColor) {
    if (this.#part.set('color', value)) notifyOwningBodyPart(this);
  }

  render() {
    return nothing;
  }

  readonly #part = new PartProperties<Pick<SceneShape, 'type' | 'position' | 'orientation' | 'scale' | 'color'>>(this, {
    type: 'cube',
    position: [0, 0, 0],
    orientation: null,
    scale: [1, 1, 1],
    color: '#ffffff'
  });
}
