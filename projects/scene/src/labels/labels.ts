// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators/property.js';

import { notifyOwningScene } from '../internal/composition/scene/notifications.js';
import { bindCountLimit, bindSceneAccessor } from '../internal/dom/bind-accessor.js';
import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { sceneInteractive, registerInteractiveLayer } from '../internal/interaction/layer-state.js';
import type { SceneInteractionTarget } from '../internal/interaction/target.js';
import type { LabelSource } from '../internal/layers/labels/buffer.js';
import { normalizeLabelScaleUnit, type LabelScaleUnit } from '../internal/layers/labels/data.js';
import { labelLayers, publishLabelLayer, registerLabelLayer } from '../internal/layers/labels/layer-state.js';
import { FramedElement } from '../internal/layers/layer-element.js';
import { LABEL } from '../internal/records/layouts/built-ins.js';
import type { ScenePublishOptions } from '../internal/records/packed-record-source.js';

const labelSource = bindSceneAccessor<'source', LabelSource | null>(labelLayers.getSource, labelLayers.setSource);

const scaleUnitConverter = { fromAttribute: normalizeLabelScaleUnit };

/**
 * @element nve-scene-labels
 * @description Renders streamed, camera-facing text with depth-tested signed-distance-field glyphs. Provide an accessible name and fallback
 * content on the owning scene when labels convey required information.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/labels
 * @event {SceneClick} nve-scene-click - Dispatched when pointer activation resolves to this layer.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched when the pointer enters this layer.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched when the pointer leaves this layer.
 * @stable false
 */
export class SceneLabels extends FramedElement implements SceneInteractionTarget {
  static styles = createSceneHostStyles();

  static readonly layout = LABEL;

  static readonly metadata = {
    tag: 'nve-scene-labels',
    version: '0.0.0'
  };

  constructor() {
    super();
    registerInteractiveLayer(this);
    registerLabelLayer(this);
  }

  /**
   * Enables automatic pointer hit testing and routed interaction events; default false.
   * Picking hits visible glyph pixels and ignores transparent gaps. Assign application
   * identities through source.featureIds on the LabelBuffer, then publish() to capture changes.
   */
  @property({ type: Boolean })
  @sceneInteractive()
  accessor interactive!: boolean;

  /**
   * LabelBuffer containing text, position, scale, and color, or a compatible external
   * packed source. Null renders nothing. Update record handles and call publish() to
   * capture changed numeric records. Each consumer owns its published snapshot.
   * Text uses a printable ASCII atlas with a replacement glyph for unsupported characters.
   */
  @labelSource()
  accessor source!: LabelSource | null;

  /** Record count limit. Set to undefined to render the complete source. */
  @bindCountLimit(labelLayers)
  accessor countLimit!: number | undefined;

  /**
   * Unit used by every record's scale. Default pixel keeps stable CSS-pixel height as
   * the camera moves. Use world to size labels in scene units.
   */
  @property({ attribute: 'scale-unit', converter: scaleUnitConverter })
  scaleUnit: LabelScaleUnit = 'pixel';

  /**
   * Synchronously captures changed records and the selected active prefix for this layer.
   * start and count select records, not bytes; activeCount chooses the complete prefix.
   * Without options, uses the buffer's count. Other consumers of the same source remain
   * unchanged until they publish; recovery restores this layer's last captured state.
   */
  publish(options?: ScenePublishOptions): void {
    publishLabelLayer(this, options);
  }

  protected override updated(): void {
    notifyOwningScene(this);
  }
}
