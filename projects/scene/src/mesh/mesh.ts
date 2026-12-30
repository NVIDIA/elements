// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { PartProperties } from '../body/part-properties.js';
import { reportError, reportWarning } from '../internal/diagnostics/reporter.service.js';
import { createSceneHostStyles } from '../internal/dom/host-styles.js';
import { featureId } from '../internal/interaction/element-feature-id.js';
import { notifyOwningBodyPart } from '../internal/layers/body/part-notifications.js';
import { MarkerBuffer, type MarkerInit, type MarkerSource } from '../internal/layers/markers/buffer.js';
import { MarkerLayerElement } from '../internal/layers/markers/layer-element.js';
import { MeshAssetLoader } from '../internal/layers/mesh/asset-loader.js';
import { prepareMeshGeometryCapture } from '../internal/layers/mesh/capture.js';
import {
  EMPTY_MESH_GEOMETRY,
  MESH_FLOAT_ATTRIBUTES,
  MESH_GEOMETRY_ATTRIBUTES
} from '../internal/layers/mesh/geometry.js';
import { meshLayers } from '../internal/layers/mesh/layer-state.js';
import type { SceneTextureCaptureResult } from '../internal/layers/mesh/layer-state.js';
import type { SceneMeshGeometry } from '../internal/layers/mesh/types.js';
import { isSceneBodyPart } from '../internal/layers/registry.js';
import type { Quaternion, Vec3 } from '../internal/math/types.js';
import { SnapshotCapture, SynchronousCaptureLimitError } from '../internal/rendering/capture.js';

interface SceneMeshGeometryPublishRange {
  /** Number of vertices, or number of scalar indices for the indices attribute. */
  readonly count?: number;
  /** First vertex, or first scalar index for the indices attribute. */
  readonly start?: number;
}

/** Selects producer records to capture for one mesh geometry attribute. */
export type SceneMeshGeometryPublishOptions = SceneMeshGeometryPublishRange &
  (
    | {
        readonly attribute: Exclude<SceneMeshGeometryAttribute, 'indices'>;
        /** Optional replacement producer array. Omit to publish from the current geometry source. */
        readonly source?: Float32Array | null;
      }
    | {
        readonly attribute: 'indices';
        /** Optional replacement producer array. Omit to publish from the current geometry source. */
        readonly source?: Uint32Array | null;
      }
  );

/** Mesh attribute accepted by SceneMesh.publishGeometry(). */
export type SceneMeshGeometryAttribute = 'positions' | 'normals' | 'uvs' | 'colors' | 'indices';

export type { SceneTextureCaptureResult };
export type MeshInstanceSource = MarkerSource;
type MeshProducer = {
  -readonly [Key in keyof SceneMeshGeometry]?: NonNullable<SceneMeshGeometry[Key]>;
};

/**
 * @element nve-scene-mesh
 * @description Renders triangle geometry from arrays or a file as a standalone layer or a body part.
 * Standalone meshes support lit and unlit shading, textures, and instances. A body selects shading for all its parts.
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/scene/mesh
 * @stable false
 */
export class SceneMesh extends MarkerLayerElement<MeshInstanceSource, MarkerInit> {
  static styles = createSceneHostStyles();
  static readonly metadata = { tag: 'nve-scene-mesh', version: '0.0.0' };

  #geometry: SceneMeshGeometry | null = null;
  readonly #capture = new SnapshotCapture(error =>
    reportError(this, 'mesh-geometry', error instanceof Error ? error.message : String(error))
  );
  readonly #loader = new MeshAssetLoader(this, (geometry, signal) =>
    geometry ? this.#prepareGeometry(geometry, signal) : this.#applyGeometry(null)
  );

  /**
   * Reflected geometry file URL, loaded while connected. Its case-insensitive path extension
   * selects a lazy decoder, ignoring query and fragment; the original fragment passes unchanged
   * for sub-asset selection. The file must decode to one untransformed mesh, as STL does. Failures
   * reject loadComplete and report mesh-src. Assigning geometry clears src.
   */
  @property({
    type: String,
    reflect: true,
    converter: { fromAttribute: (value: string | null) => value ?? '', toAttribute: (value: string) => value || null }
  })
  get src(): string {
    return this.#loader.src;
  }

  set src(value: string) {
    this.#loader.src = value;
  }

  /**
   * Current file request and geometry capture, resolving before GPU presentation.
   * Changing src, assigning geometry, or disconnecting cancels pending work with AbortError;
   * only the newest request can apply. An unfinished request restarts on reconnect.
   */
  get loadComplete(): Promise<void> {
    return Promise.all([this.#loader.loadComplete, this.#capture.complete]).then(() => this.#capture.complete);
  }

  /** Body-local translation in x y z order. Applies only to direct nve-scene-body children. */
  @property({ type: Array, noAccessor: true })
  get position(): Vec3 {
    return this.#part.values.position;
  }

  set position(value: Vec3 | null) {
    this.#part.set('position', value ?? [0, 0, 0]);
  }

  /** Body-local x y z w quaternion; null uses identity. Applies only to direct nve-scene-body children. */
  @property({ type: Array, noAccessor: true })
  get orientation(): Quaternion | null {
    return this.#part.values.orientation;
  }

  set orientation(value: Quaternion | null) {
    this.#part.set('orientation', value ?? null);
  }

  /** Nonzero body-local scale in x y z order. Applies only to direct nve-scene-body children. */
  @property({ type: Array, noAccessor: true })
  get scale(): Vec3 {
    return this.#part.values.scale;
  }

  set scale(value: Vec3 | null) {
    this.#part.set('scale', value ?? [1, 1, 1]);
  }

  /** Stable application identity returned when picking the uninstanced mesh. */
  @property({ attribute: 'feature-id', converter: featureId.converter })
  @featureId.accessor()
  accessor featureId!: number | undefined;

  /**
   * Complete geometry snapshot; omitted arrays clear prior fields, and null clears geometry.
   * Assigning clears src. Keep arrays unchanged until loadComplete settles. Large captures
   * yield and retain accepted data until success. Reassign or use publishGeometry() for edits.
   * Materials, textures, and instances remain independent.
   */
  @property({ attribute: false })
  get geometry(): SceneMeshGeometry | null {
    return this.#geometry;
  }

  set geometry(value: SceneMeshGeometry | null) {
    this.#loader.geometryAssigned();
    try {
      this.#applyGeometry(value);
    } catch (error) {
      if (value === null || !(error instanceof SynchronousCaptureLimitError)) throw error;
      void this.#prepareGeometry(value);
    }
  }

  #prepareGeometry(value: SceneMeshGeometry, signal?: AbortSignal): Promise<void> {
    return this.#capture.run(
      async context => {
        const captured = await prepareMeshGeometryCapture(value, context);
        if (!captured || !context.isCurrent()) return;
        const previous = this.#geometry;
        meshLayers.applyCapturedGeometry(this, captured);
        this.#storeProducerGeometry(value);
        this.requestUpdate('geometry', previous);
      },
      { signal }
    );
  }

  /**
   * Captures an owned texture for rendering and device recovery. The newest request wins.
   * Keep the caller-owned bitmap open until the promise settles. Pass null to clear the
   * texture. A failed capture reports mesh-texture-capture and makes the mesh inert
   * until a valid replacement or clear.
   */
  setTexture(source: ImageBitmap | null): Promise<SceneTextureCaptureResult> {
    return meshLayers.captureTexture(this, source).then(result => {
      this.#updateInactiveDiagnostic();
      return result;
    });
  }

  /**
   * Captures changed values for one geometry attribute. Start and count select vertices or,
   * for indices, scalar entries. Omit source to read the current producer array. Invalid
   * ranges or values throw and preserve the last valid snapshot. Assign geometry and
   * await loadComplete to replace large arrays.
   */
  publishGeometry(options: SceneMeshGeometryPublishOptions): void {
    const attribute = geometryAttribute(options);
    const { start, count, source: replacement } = options;
    const source = replacement === undefined ? (this.#producer[attribute] ?? null) : replacement;
    let applied = true;
    if (replacement !== undefined && start === undefined && count === undefined) {
      meshLayers.setGeometryProperty(this, attribute, replacement);
    } else {
      applied = meshLayers.publishGeometry(this, { attribute, count, source, start }) === 'applied';
    }
    this.#capture.cancel();
    if (replacement !== undefined) {
      // Both publication paths validate the typed array before changing the producer.
      if (replacement === null) Reflect.deleteProperty(this.#producer, attribute);
      else Reflect.set(this.#producer, attribute, replacement);
      this.#updateGeometry();
    }
    if (applied) notifyOwningBodyPart(this);
  }

  /** CSS base-color factor multiplied with mesh colors and texture samples. */
  @property({ type: String }) color = '#ffffff';
  #producer: MeshProducer = {};

  #applyGeometry(value: SceneMeshGeometry | null): void {
    const previous = this.#geometry;
    meshLayers.replaceGeometry(this, value === null ? EMPTY_MESH_GEOMETRY : value);
    this.#capture.cancel();
    this.#storeProducerGeometry(value);
    this.requestUpdate('geometry', previous);
  }

  readonly #part = new PartProperties<Pick<SceneMesh, 'position' | 'orientation' | 'scale'>>(this, {
    position: [0, 0, 0],
    orientation: null,
    scale: [1, 1, 1]
  });

  #updateInactiveDiagnostic(): void {
    const part = isSceneBodyPart(this);
    const active = part
      ? this.source !== null ||
        this.frame !== null ||
        this.featureId !== undefined ||
        this.interactive ||
        this.shading !== 'lit' ||
        meshLayers.hasTexture(this)
      : !isIdentityTransform(this.#part.values.position, this.#part.values.orientation, this.#part.values.scale);
    reportWarning(
      this,
      'mesh-property-inactive',
      active &&
        (part
          ? 'The body controls source, frame, feature-id, interactive, and shading for its mesh parts. Parts ignore textures.'
          : 'Mesh position, orientation, and scale apply only to direct nve-scene-body children.')
    );
  }

  #storeProducerGeometry(geometry: SceneMeshGeometry | null): void {
    const producer: MeshProducer = {};
    for (const attribute of MESH_FLOAT_ATTRIBUTES) {
      const source = geometry?.[attribute];
      if (source instanceof Float32Array) producer[attribute] = source;
    }
    const indices = geometry?.indices;
    if (indices instanceof Uint32Array) producer.indices = indices;
    this.#producer = producer;
    this.#updateGeometry();
  }

  #updateGeometry(): void {
    const { positions } = this.#producer;
    this.#geometry = positions ? { positions, ...this.#producer } : null;
  }

  constructor() {
    super('cube', { create: records => new MarkerBuffer({ records }), kind: 'marker' });
    featureId.register(this);
    meshLayers.register(this);
  }
  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('color')) meshLayers.setColor(this, this.color);
    const partInputs = ['color', 'opacity', 'geometry', 'position', 'orientation', 'scale'] as const;
    if (partInputs.some(input => changed.has(input))) notifyOwningBodyPart(this);
    this.#updateInactiveDiagnostic();
  }
  override connectedCallback(): void {
    super.connectedCallback();
    this.#loader.connect();
    this.#updateInactiveDiagnostic();
  }
  override disconnectedCallback(): void {
    this.#capture.cancel();
    this.#loader.disconnect();
    super.disconnectedCallback();
  }
}

function geometryAttribute(options: unknown): SceneMeshGeometryAttribute {
  const name = options && typeof options === 'object' && 'attribute' in options ? String(options.attribute) : undefined;
  const attribute = MESH_GEOMETRY_ATTRIBUTES.find(key => key === name);
  if (!attribute) throw new TypeError('Mesh geometry publication requires a supported attribute.');
  return attribute;
}

function isIdentityTransform(
  position: Readonly<Vec3>,
  orientation: Readonly<Quaternion> | null,
  scale: Readonly<Vec3>
): boolean {
  const rotation = orientation ?? [0, 0, 0, 1];
  return (
    position.every(value => value === 0) &&
    rotation[0] === 0 &&
    rotation[1] === 0 &&
    rotation[2] === 0 &&
    rotation[3] === 1 &&
    scale.every(value => value === 1)
  );
}
