// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';

import { sceneOpacity, opacityConverter } from '../../composition/frame/opacity.js';
import { sceneLayerFrameReference } from '../../composition/frame/state.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { bindCountLimit } from '../../dom/bind-accessor.js';
import { sceneInteractive, registerInteractiveLayer } from '../../interaction/layer-state.js';
import type { SceneInteractionTarget } from '../../interaction/target.js';
import { MARKER } from '../../records/layouts/built-ins.js';
import type * as sources from '../../records/packed-record-source.js';
import type { SceneMarkerPublishOptions } from '../../records/packed-record-source.js';
import { normalizeShading, type SceneShading } from '../../rendering/lighting.js';
import { markerLayers } from './layer-state.js';
import type { SemanticMarkerKind } from './record-format.js';

interface MarkerLayerSourceConfig<Source extends sources.AnyPackedRecordSource<'marker'>, Init> {
  readonly Buffer: new (options: { readonly records: readonly Init[] }) => Source;
  readonly kind: SemanticMarkerKind;
  readonly defaultShading?: SceneShading;
}

/**
 * @event {SceneClick} nve-scene-click - Dispatched when pointer activation resolves to this layer.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched when the pointer enters this layer.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched when the pointer leaves this layer.
 */
export abstract class MarkerLayerElement<Source extends sources.AnyPackedRecordSource<'marker'>, Init = never>
  extends LitElement
  implements SceneInteractionTarget
{
  static readonly layout = MARKER;

  /**
   * Selects lit shading for depth cues or unlit shading for data colors independent of surface orientation.
   * Polygons default to unlit. Other surfaces default to lit. Invalid values restore the layer default.
   * A body controls shading for all its parts. Changes preserve geometry, tint, opacity, and picking.
   */
  @property({ type: String })
  get shading(): SceneShading {
    return markerLayers.getShading(this);
  }

  set shading(value: SceneShading) {
    markerLayers.setShading(this, normalizeShading(value, this.#sourceConfig.defaultShading));
  }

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

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'source'];
  }

  readonly #sourceConfig: MarkerLayerSourceConfig<Source, Init>;

  protected constructor(sourceConfig: MarkerLayerSourceConfig<Source, Init>) {
    super();
    const kind = sourceConfig.kind === 'marker' ? 'cube' : sourceConfig.kind;
    this.#sourceConfig = sourceConfig;
    registerInteractiveLayer(this);
    markerLayers.register(this, kind, sourceConfig.defaultShading);
  }

  /**
   * Enables automatic nve-scene-click, nve-scene-pointerenter, and nve-scene-pointerleave
   * events; default false avoids picking work for decorative geometry. Records create no
   * DOM targets: detail.target identifies submitted slots and detail.featureId provides
   * application identity. Explicit scene.pick() includes rendered geometry regardless.
   */
  @property({ type: Boolean })
  @sceneInteractive()
  accessor interactive!: boolean;

  /**
   * Packed instances: use the primitive's matching buffer, or MarkerBuffer for body, mesh,
   * and polygon; layers reject other buffers. External sources must meet layer encoding. The HTML
   * attribute initializes from strict JSON records; this property accepts packed sources,
   * never arrays, and does not reflect. Removing the attribute clears source. Edit records,
   * then publish() on each consumer.
   */
  @property({ attribute: false })
  get source(): Source | sources.ExternalMarkerSource | null {
    return markerLayers.getAppearance(this).source as Source | sources.ExternalMarkerSource | null;
  }

  set source(value: Source | sources.ExternalMarkerSource | null) {
    const previous = this.source;
    markerLayers.setSource(this, value, this.#sourceConfig.kind);
    reportError(this, 'layer-source-invalid');
    this.requestUpdate('source', previous);
  }

  /**
   * Limits rendered records independently of source count; undefined uses the complete
   * active prefix. Shrinking a source clamps effective draw count without rewriting the
   * authored limit. Regrowing can restore records under that same limit.
   */
  @bindCountLimit(markerLayers)
  accessor countLimit!: number | undefined;

  /**
   * Captures instance geometry for this layer and feature IDs for the entire source.
   * Use start and count for one range or ranges for a batch. Includes newly active records.
   * Invalid options throw. Invalid geometry hides the layer until a valid publication.
   * For mesh vertices or indices, use publishGeometry().
   */
  publish(options?: SceneMarkerPublishOptions): void {
    markerLayers.publish(this, options);
  }

  render() {
    return nothing;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    markerLayers.connect(this);
  }

  override disconnectedCallback(): void {
    markerLayers.disconnect(this);
    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (name === 'source' && oldValue !== newValue) this.#setSourceAttribute(newValue);
  }

  #setSourceAttribute(value: string | null): void {
    if (value === null) {
      this.source = null;
      return;
    }
    try {
      const records: unknown = JSON.parse(value);
      if (!Array.isArray(records)) throw new TypeError('The source attribute must contain a JSON array.');
      this.source = new this.#sourceConfig.Buffer({ records: records as readonly Init[] });
    } catch (error) {
      const previous = this.source;
      markerLayers.setSource(this, null);
      this.requestUpdate('source', previous);
      reportError(this, 'layer-source-invalid', sourceErrorMessage(error));
    }
  }
}

function sourceErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? ` ${error.message}` : '';
  return `The source attribute must contain valid JSON records for this layer.${detail}`;
}
