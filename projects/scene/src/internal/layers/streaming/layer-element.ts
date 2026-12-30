// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import { sceneOpacity, opacityConverter } from '../../composition/frame/opacity.js';
import { sceneLayerFrameReference } from '../../composition/frame/state.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { bindCountLimit } from '../../dom/bind-accessor.js';
import { sceneInteractive, registerInteractiveLayer } from '../../interaction/layer-state.js';
import type { SceneInteractionTarget } from '../../interaction/target.js';
import type { LayoutDescriptor } from '../../records/layouts/define-layout.js';
import type { ScenePublishOptions } from '../../records/packed-record-source.js';
import type { LineTopology, LineWidthUnit } from '../lines/data.js';
import type * as layers from './layer-state.js';
import { streamingLayers, publishStreamingLayer, registerStreamingLayer } from './layer-state.js';

/**
 * Shared Lit host for streamed point, line, and triangle layers.
 *
 * @event {SceneClick} nve-scene-click - Dispatched when pointer activation resolves to this layer.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched when the pointer enters this layer.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched when the pointer leaves this layer.
 */
export abstract class StreamingLayerElement<Source extends layers.StreamingLayerSource>
  extends LitElement
  implements SceneInteractionTarget
{
  /**
   * Multiplies source alpha along the resolved frame chain.
   * By default and for invalid values, the layer adds no attenuation.
   * Finite values clamp to [0, 1]. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  @sceneOpacity()
  accessor opacity!: number;

  /**
   * Names the owning coordinate frame instead of the nearest DOM ancestor frame.
   * Resolves in the nearest model scope, then outward; qualified paths such as arm/tcp
   * address model members. Omit to use DOM ancestry. Missing, duplicate, cross-scene,
   * or cyclic references report frame-unresolved and suppress this contribution until
   * corrected. Hidden or invalid resolved ancestors also suppress it.
   */
  @property({ type: String })
  @sceneLayerFrameReference()
  accessor frame!: string | null;

  protected constructor(
    kind: layers.StreamingLayerKind | 'triangles',
    layout: LayoutDescriptor,
    options: { topology?: LineTopology; widthUnit?: LineWidthUnit } = {}
  ) {
    super();
    registerInteractiveLayer(this);
    registerStreamingLayer(this, {
      countDivisor: kind === 'triangles' ? 3 : undefined,
      kind: kind === 'triangles' ? 'triangle' : kind,
      layout,
      ...options
    });
  }

  /**
   * Enables automatic pointer hit testing and routed nve-scene-click, nve-scene-pointerenter,
   * and nve-scene-pointerleave events on this layer. Enable it for geometry users can
   * interact with. Read event.detail.target for source indices and
   * event.detail.featureId for application identity. Explicit scene.pick() ignores this setting.
   */
  @property({ type: Boolean })
  @sceneInteractive()
  accessor interactive!: boolean;

  /**
   * PointBuffer, LineVertexBuffer, TriangleVertexBuffer, or compatible external source;
   * null renders nothing. Capacity never resizes; count is the active prefix. Empty sources
   * are valid and skip GPU allocation. Edit records or mutableBytes, then publish() on each
   * consumer. Direct byte access disables prepared-source caching; record APIs advance version.
   */
  get source(): Source | null {
    return streamingLayers.getSource(this) as Source | null;
  }

  set source(value: Source | null) {
    streamingLayers.setSource(this, value);
  }

  /**
   * Limits rendered records independently of source count; undefined uses the complete
   * active prefix. Shrinking clamps effective draw count while preserving this authored
   * limit, so regrowing can restore records without rewriting it.
   */
  @bindCountLimit(streamingLayers)
  accessor countLimit!: number | undefined;

  /**
   * Synchronously captures changed vertex or point records for this layer. Start and count
   * select a range. activeCount selects the active prefix and defaults to the source count.
   * Each layer retains its own snapshot. Invalid records, ranges, or topology counts
   * make the layer inert until a valid publication.
   */
  publish(options?: ScenePublishOptions): void {
    publishStreamingLayer(this, options);
  }

  protected override updated(): void {
    notifyOwningScene(this);
  }
}
