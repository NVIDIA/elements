// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';

import { getLocalOpacity, opacityConverter, setLocalOpacity } from '../../composition/frame/opacity.js';
import { getFrameReference, setFrameReference } from '../../composition/frame/state.js';
import { LAYER_SOURCE_INVALID } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { getLayerInteractive, registerInteractiveLayer, setLayerInteractive } from '../../interaction/layer-state.js';
import type { SceneInteractionTarget } from '../../interaction/target.js';
import type { PrimitiveKind } from '../../math/primitive-geometry.js';
import {
  getPackedRecordKind,
  isExternalPackedRecordSource,
  isPackedRecordSource,
  type AnyPackedRecordSource,
  type ExternalMarkerSource,
  type SceneMarkerPublishOptions
} from '../../records/packed-record-source.js';
import { normalizeShading, type SceneShading } from '../../rendering/lighting.js';
import {
  connectMarkerLayer,
  disconnectMarkerLayer,
  getLayerCount,
  getLayerInstances,
  getLayerShading,
  publishLayerInstances,
  registerMarkerLayer,
  setLayerCount,
  setLayerInstances,
  setLayerShading
} from './layer-state.js';
import { getSemanticMarkerKind, type SemanticMarkerKind } from './semantic-brand.js';

interface MarkerLayerSourceConfig<Source extends AnyPackedRecordSource<'marker'>, Init> {
  readonly create: (records: readonly Init[]) => Source;
  readonly kind: SemanticMarkerKind;
  readonly defaultShading?: SceneShading;
}

/**
 * @event {SceneClick} nve-scene-click - Dispatched when pointer activation resolves to this layer.
 * @event {ScenePointerEnter} nve-scene-pointerenter - Dispatched when the pointer enters this layer.
 * @event {ScenePointerLeave} nve-scene-pointerleave - Dispatched when the pointer leaves this layer.
 */
export abstract class MarkerLayerElement<Source extends AnyPackedRecordSource<'marker'>, Init = never>
  extends LitElement
  implements SceneInteractionTarget
{
  /**
   * Selects lit shading for depth cues or unlit shading for data colors independent of surface orientation.
   * Polygons default to unlit. Other surfaces default to lit. Invalid values restore the layer default.
   * A body controls shading for all its parts. Changes preserve geometry, tint, opacity, and picking.
   */
  @property({ type: String })
  get shading(): SceneShading {
    return getLayerShading(this);
  }

  set shading(value: SceneShading) {
    setLayerShading(this, normalizeShading(value, this.#sourceConfig.defaultShading));
  }

  /**
   * Multiplies source alpha along the resolved frame chain.
   * By default and for invalid values, the layer adds no attenuation.
   * Finite values clamp to [0, 1]. Zero disables drawing and picking.
   */
  @property({ converter: opacityConverter })
  get opacity(): number {
    return getLocalOpacity(this);
  }

  set opacity(value: number) {
    setLocalOpacity(this, value);
  }

  /**
   * Names the owning coordinate frame instead of the nearest DOM ancestor frame.
   * Resolves in the nearest model scope, then outward; qualified paths such as arm/tcp
   * address model members. Omit to use DOM ancestry. Missing, duplicate, cross-scene,
   * or cyclic references report frame-unresolved and suppress this contribution until
   * corrected. Hidden or invalid resolved ancestors also suppress it.
   */
  @property({ type: String })
  get frame(): string | null {
    return getFrameReference(this);
  }

  set frame(value: string | null) {
    const previous = this.frame;
    setFrameReference(this, value);
    this.requestUpdate('frame', previous);
  }

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'source'];
  }

  readonly #sourceConfig: MarkerLayerSourceConfig<Source, Init>;

  protected constructor(kind: PrimitiveKind, sourceConfig: MarkerLayerSourceConfig<Source, Init>) {
    super();
    this.#sourceConfig = sourceConfig;
    registerInteractiveLayer(this);
    registerMarkerLayer(this, kind, sourceConfig.defaultShading);
  }

  /**
   * Enables automatic nve-scene-click, nve-scene-pointerenter, and nve-scene-pointerleave
   * events; default false avoids picking work for decorative geometry. Records create no
   * DOM targets: detail.target identifies submitted slots and detail.featureId provides
   * application identity. Explicit scene.pick() includes rendered geometry regardless.
   */
  @property({ type: Boolean })
  get interactive(): boolean {
    return getLayerInteractive(this);
  }

  set interactive(value: boolean) {
    setLayerInteractive(this, value);
  }

  /**
   * Packed instances: use the primitive's matching buffer, or MarkerBuffer for body, mesh,
   * and polygon; layers reject other buffers. External sources must meet layer encoding. The HTML
   * attribute initializes from strict JSON records; this property accepts packed sources,
   * never arrays, and does not reflect. Removing the attribute clears source. Edit records,
   * then publish() on each consumer.
   */
  @property({ attribute: false })
  get source(): Source | ExternalMarkerSource | null {
    return getLayerInstances(this) as Source | ExternalMarkerSource | null;
  }

  set source(value: Source | ExternalMarkerSource | null) {
    this.#assertSource(value);
    const previous = this.source;
    setLayerInstances(this, value);
    this.#updateSourceDiagnostic(false, '');
    this.requestUpdate('source', previous);
  }

  /**
   * Limits rendered records independently of source count; undefined uses the complete
   * active prefix. Shrinking a source clamps effective draw count without rewriting the
   * authored limit. Regrowing can restore records under that same limit.
   */
  get countLimit(): number | undefined {
    return getLayerCount(this);
  }

  set countLimit(value: number | undefined) {
    setLayerCount(this, value);
  }

  /**
   * Captures instance geometry for this layer and feature IDs for the entire source.
   * Use start and count for one range or ranges for a batch. Includes newly active records.
   * Invalid options throw. Invalid geometry hides the layer until a valid publication.
   * For mesh vertices or indices, use publishGeometry().
   */
  publish(options?: SceneMarkerPublishOptions): void {
    publishLayerInstances(this, options);
  }

  render() {
    return nothing;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    connectMarkerLayer(this);
  }

  override disconnectedCallback(): void {
    disconnectMarkerLayer(this);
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
      this.source = this.#sourceConfig.create(records as readonly Init[]);
    } catch (error) {
      const previous = this.source;
      setLayerInstances(this, null);
      this.requestUpdate('source', previous);
      this.#updateSourceDiagnostic(true, sourceErrorMessage(error));
    }
  }

  #assertSource(value: Source | ExternalMarkerSource | null): void {
    if (value === null) return;
    if (!isPackedRecordSource(value) || getPackedRecordKind(value) !== 'marker') throw sourceTypeError();
    if (isExternalPackedRecordSource(value)) return;
    if (getSemanticMarkerKind(value) !== this.#sourceConfig.kind) throw sourceTypeError();
  }

  #updateSourceDiagnostic(active: boolean, message: string): void {
    diagnosticReporterService.update({
      active,
      code: LAYER_SOURCE_INVALID,
      element: this,
      message,
      severity: 'error'
    });
  }
}

function sourceTypeError(): TypeError {
  return new TypeError(
    'Layer source must be its matching record buffer, a compatible external marker source, or null.'
  );
}

function sourceErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? ` ${error.message}` : '';
  return `The source attribute must contain valid JSON records for this layer.${detail}`;
}
