// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  type AlphaSummary,
  EMPTY_ALPHA_SUMMARY,
  replaceAlphaSummary,
  summarizeAlpha,
  summarizeRGBAAlpha
} from '../../color/alpha.js';
import { parseCSSColor } from '../../color/color.js';
import type { RGBA } from '../../color/types.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError, reportWarning } from '../../diagnostics/reporter.service.js';
import { scenePlatform } from '../../gpu/platform.js';
import { assertSynchronousCapture } from '../../rendering/capture.js';
import { createPreparationContext, PREPARATION_CHUNK_SIZE, runPreparation } from '../../rendering/preparation.js';
import type { RangeInterval } from '../../structures/range-interval.js';
import { Registration } from '../../structures/registration.js';
import { VersionedRangeJournal } from '../../structures/versioned-range-journal.js';
import { notifyOwningBodyPart } from '../body/part-notifications.js';
import { markerLayers } from '../markers/layer-state.js';
import { captureMeshGeometryReplacement, meshGeometryScalarCount, type CapturedMeshGeometry } from './capture.js';
import {
  EMPTY_MESH_GEOMETRY,
  hasSameMeshTopology,
  MESH_GEOMETRY_ATTRIBUTES,
  MESH_GEOMETRY_WIDTHS,
  meshGeometryArrayType,
  validateMeshGeometry,
  validateMeshGeometryRange,
  type MeshGeometryInput
} from './geometry.js';
import {
  createMeshGeometryCopy,
  finishMeshGeometryCopy,
  prepareMeshGeometryCopyRange,
  type MeshGeometryCopy
} from './publication.js';
import type * as meshData from './render-data.js';
import { createConstructedMeshRenderData, createMeshGeometryAttributeVersions } from './render-data.js';
import type { SceneMeshGeometry } from './types.js';

interface MeshGeometryPublication {
  readonly attribute: meshData.MeshGeometryAttribute;
  readonly count?: number;
  readonly source: Float32Array | Uint32Array | null;
  readonly start?: number;
}

export type SceneTextureCaptureResult =
  | { readonly status: 'applied' }
  | { readonly status: 'failed' }
  | { readonly status: 'superseded' };

interface MeshState {
  geometry: MeshGeometryInput;
  alphaSummary: AlphaSummary;
  readonly attributeVersions: Record<meshData.MeshGeometryAttribute, number>;
  texture: ImageBitmap | null;
  textureError: boolean;
  textureRequest: number;
  color: RGBA;
  version: number;
  topologyVersion: number;
  geometryError: boolean;
  readonly sharedAttributes: Map<meshData.MeshGeometryAttribute, 'shared' | PendingGeometryCopy>;
  pendingGeometryUploads: Partial<Record<meshData.MeshGeometryAttribute, VersionedRangeJournal>>;
}

interface PendingGeometryCopy extends MeshGeometryCopy {
  version: number;
  alphaSummary: AlphaSummary;
  readonly uploads: VersionedRangeJournal;
  readonly attribute: meshData.MeshGeometryAttribute;
}

type PreparedGeometryPublication = ReturnType<typeof prepareGeometryPublication>;

interface GeometryReplacementUpdate extends Partial<CapturedMeshGeometry> {
  readonly geometry: MeshGeometryInput;
  readonly attribute?: meshData.MeshGeometryAttribute;
  readonly invalid?: boolean;
}

const states = new Registration<HTMLElement, MeshState>('Element is not a registered scene mesh.');

export const meshLayers = {
  register(mesh: HTMLElement): void {
    states.set(mesh, {
      alphaSummary: EMPTY_ALPHA_SUMMARY,
      attributeVersions: createMeshGeometryAttributeVersions(),
      geometry: EMPTY_MESH_GEOMETRY,
      texture: null,
      textureError: false,
      textureRequest: 0,
      color: [1, 1, 1, 1],
      version: 0,
      topologyVersion: 0,
      geometryError: false,
      sharedAttributes: new Map(),
      pendingGeometryUploads: {}
    });
  },

  ...states.readers(createMeshRenderData),

  /** Captured geometry for body compilation; null while empty or invalid. */
  getPartGeometry(mesh: HTMLElement): SceneMeshGeometry | null {
    const state = states.require(mesh);
    if (state.geometryError || !state.geometry.positions) return null;
    shareGeometry(state);
    return { ...state.geometry, positions: state.geometry.positions };
  },

  hasTexture(mesh: HTMLElement): boolean {
    return states.require(mesh).texture !== null;
  },

  setGeometryProperty(mesh: HTMLElement, name: meshData.MeshGeometryAttribute, value: unknown): void {
    const state = states.require(mesh);
    const ArrayType = meshGeometryArrayType(name);
    if (value !== null && !(value instanceof ArrayType))
      throw new TypeError(`${name} must be the specified typed array or null.`);
    const next = { ...state.geometry, [name]: value };
    assertSynchronousCapture(meshGeometryScalarCount(next), 'geometry');
    // A retained attribute with a pending copy exceeds the synchronous capture budget.
    installGeometryReplacement(mesh, state, { ...captureMeshGeometryReplacement(next), attribute: name });
  },

  /** Validates and captures one complete mesh geometry generation. */
  replaceGeometry(mesh: HTMLElement, input: unknown): void {
    installGeometryReplacement(mesh, states.require(mesh), captureMeshGeometryReplacement(input));
  },

  /** Installs a complete private capture without rescanning its validated arrays. */
  applyCapturedGeometry(mesh: HTMLElement, capture: CapturedMeshGeometry): void {
    installGeometryReplacement(mesh, states.require(mesh), capture);
  },

  /** Captures and validates one changed range, detaching shared snapshots only before mutation. */
  publishGeometry(mesh: HTMLElement, publication: MeshGeometryPublication): 'applied' | 'pending' {
    const state = states.require(mesh);
    const prepared = prepareGeometryPublication(state, publication);
    if (queueGeometryCopy(mesh, state, prepared)) return 'pending';
    applyGeometryPublication(state, prepared);
    state.geometryError = false;
    const { attribute } = prepared;
    advanceGeometryPublication(state, attribute, state.attributeVersions[attribute] + 1);
    if (attribute !== 'indices') recordGeometryUpload(state, attribute, prepared.ranges);
    notifyMeshChange(mesh, state);
    return 'applied';
  },

  async captureTexture(mesh: HTMLElement, source: ImageBitmap | null): Promise<SceneTextureCaptureResult> {
    if (source !== null && !(typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap)) {
      throw new TypeError('Texture source must be an ImageBitmap or null.');
    }
    const state = states.require(mesh);
    const request = ++state.textureRequest;
    const captured = source === null ? null : await captureTextureSource(source);
    if (request !== state.textureRequest) {
      captured?.close();
      return Object.freeze({ status: 'superseded' });
    }
    state.texture?.close();
    state.texture = captured ?? null;
    state.textureError = captured === undefined;
    state.version += 1;
    notifyMeshChange(mesh, state);
    return Object.freeze({ status: captured === undefined ? 'failed' : 'applied' });
  },

  setColor(mesh: HTMLElement, source: string): void {
    const color = parseCSSColor(source);
    const state = states.require(mesh);
    state.color = color ?? [1, 1, 1, 1];
    if (color) state.version += 1;
    notifyOwningScene(mesh);
  }
};

function createMeshRenderData(mesh: HTMLElement, mode: 'read' | 'take'): meshData.MeshRenderData {
  const state = states.require(mesh);
  shareGeometry(state);
  const { geometryUploadBaseVersions, geometryUploadRanges } = takeGeometryUploadHistory(state, mode === 'take');
  return createConstructedMeshRenderData({
    alphaSummary: state.alphaSummary,
    color: state.color,
    geometry: state.geometry,
    geometryError: state.geometryError || state.textureError,
    geometryUploadBaseVersions,
    geometryUploadRanges,
    geometryVersions: { ...state.attributeVersions },
    identityInstance: markerLayers.hasImplicitInstance(mesh),
    shading: markerLayers.getShading(mesh),
    texture: state.texture,
    topologyVersion: state.topologyVersion,
    version: state.version
  });
}

function installGeometryReplacement(
  mesh: HTMLElement,
  state: MeshState,
  { geometry, attribute, invalid = false, alphaSummary }: GeometryReplacementUpdate
): void {
  const topologyChanged =
    attribute === undefined || attribute === 'indices' || !hasSameMeshTopology(state.geometry, geometry);
  state.geometry = { ...geometry };
  state.alphaSummary = alphaSummary ?? summarizeRGBAAlpha(geometry.colors);
  state.geometryError = invalid;
  state.sharedAttributes.clear();
  state.version += 1;
  for (const changed of attribute ? [attribute] : MESH_GEOMETRY_ATTRIBUTES) state.attributeVersions[changed] += 1;
  if (topologyChanged) {
    advanceTopology(state);
  } else {
    const source = geometry[attribute];
    if (source) recordGeometryUpload(state, attribute, [{ offset: 0, size: source.byteLength }]);
    else state.pendingGeometryUploads[attribute] = undefined;
  }
  notifyMeshChange(mesh, state);
}

function prepareGeometryPublication(state: MeshState, publication: MeshGeometryPublication) {
  const { attribute, source, start = 0, count } = publication;
  const snapshot = state.geometry[attribute];
  assertPublishSource(attribute, source, snapshot);
  if (!source || !snapshot) throw new DOMException(`Mesh ${attribute} geometry is unavailable.`, 'InvalidStateError');
  const width = MESH_GEOMETRY_WIDTHS[attribute],
    capacity = source.length / width,
    records = count ?? capacity - start;
  assertGeometryPublishRange(start, records, capacity);
  const scalarStart = start * width,
    range = source.subarray(scalarStart, scalarStart + records * width),
    values = attribute === 'indices' ? new Uint32Array(range) : new Float32Array(range);
  let replacement;
  if (state.geometryError) {
    replacement = snapshot.slice();
    replacement.set(values, scalarStart);
    validateMeshGeometry({ ...state.geometry, [attribute]: replacement });
  } else validateMeshGeometryRange(attribute, values, (state.geometry.positions?.length ?? 0) / 3);
  return {
    attribute,
    start: scalarStart,
    ranges: values.length ? [{ offset: scalarStart * source.BYTES_PER_ELEMENT, size: values.byteLength }] : [],
    values,
    snapshot,
    replacement
  };
}

function applyGeometryPublication(state: MeshState, prepared: PreparedGeometryPublication): void {
  if (prepared.values.length === 0 && !prepared.replacement) return;
  const { attribute, snapshot } = prepared;
  const target = prepared.replacement ?? (state.sharedAttributes.has(attribute) ? snapshot.slice() : snapshot);
  state.alphaSummary = writePublication(state.alphaSummary, target, prepared);
  Reflect.set(state.geometry, attribute, target);
  state.sharedAttributes.delete(attribute);
}

function writePublication(
  summary: AlphaSummary,
  target: Float32Array | Uint32Array,
  prepared: PreparedGeometryPublication
): AlphaSummary {
  const { attribute, start, values } = prepared;
  let nextSummary = summary;
  if (attribute === 'colors' && values.length > 0) {
    const previous = prepared.replacement ? prepared.snapshot : target;
    const span = { stride: 4, count: values.length / 4, opaqueValue: 1 } as const;
    nextSummary = replaceAlphaSummary(
      summary,
      summarizeAlpha({ ...span, offset: start + 3, values: previous }),
      summarizeAlpha({ ...span, offset: 3, values })
    );
  }
  target.set(values, start);
  return nextSummary;
}

function shareGeometry(state: MeshState): void {
  for (const attribute of MESH_GEOMETRY_ATTRIBUTES) {
    if (state.geometry[attribute] && !state.sharedAttributes.has(attribute))
      state.sharedAttributes.set(attribute, 'shared');
  }
}

function queueGeometryCopy(mesh: HTMLElement, state: MeshState, prepared: PreparedGeometryPublication): boolean {
  const { attribute, snapshot } = prepared;
  let pending = state.sharedAttributes.get(attribute);
  if (!pending) return false;
  if (pending === 'shared') {
    if (prepared.replacement || prepared.values.length === 0 || snapshot.length <= PREPARATION_CHUNK_SIZE) return false;
    pending = {
      ...createMeshGeometryCopy(snapshot),
      attribute,
      alphaSummary: state.alphaSummary,
      version: state.attributeVersions[attribute],
      uploads: new VersionedRangeJournal()
    };
    state.sharedAttributes.set(attribute, pending);
    scheduleGeometryCopy(mesh, state, pending);
  }
  const { target } = pending;
  prepareMeshGeometryCopyRange(pending, prepared.start, prepared.values.length);
  pending.alphaSummary = writePublication(pending.alphaSummary, target, prepared);
  pending.uploads.record({
    baseVersion: pending.version,
    version: ++pending.version,
    ranges: prepared.ranges
  });
  return true;
}

function scheduleGeometryCopy(mesh: HTMLElement, state: MeshState, pending: PendingGeometryCopy): void {
  const { attribute } = pending;
  const context = createPreparationContext(() => state.sharedAttributes.get(attribute) === pending);
  void runPreparation(finishMeshGeometryCopy(pending), context)
    .then(result => {
      if (result && context.isCurrent()) {
        commitGeometryCopy(mesh, state, pending);
        updateMeshDiagnostics(mesh, state);
        notifyOwningBodyPart(mesh);
      }
    })
    .catch(() => {
      if (!context.isCurrent()) return;
      state.sharedAttributes.set(attribute, 'shared');
      reportError(mesh, 'mesh-geometry', 'Unable to prepare published mesh geometry.');
    });
}

function commitGeometryCopy(mesh: HTMLElement, state: MeshState, pending: PendingGeometryCopy): void {
  const { attribute } = pending;
  Reflect.set(state.geometry, attribute, pending.target);
  state.sharedAttributes.delete(attribute);
  advanceGeometryPublication(state, attribute, pending.version);
  if (attribute === 'colors') state.alphaSummary = pending.alphaSummary;
  const uploads = attribute === 'indices' ? undefined : pending.uploads.snapshot();
  if (uploads) getPendingGeometryUploadJournal(state, attribute).record(uploads);
  notifyOwningScene(mesh);
}

function advanceGeometryPublication(
  state: MeshState,
  attribute: meshData.MeshGeometryAttribute,
  version: number
): void {
  const count = version - state.attributeVersions[attribute];
  state.version += count;
  state.attributeVersions[attribute] = version;
  if (attribute === 'indices') advanceTopology(state, count);
}

async function captureTextureSource(source: ImageBitmap): Promise<ImageBitmap | undefined> {
  try {
    return await scenePlatform.captureImageBitmap(source);
  } catch {
    return undefined;
  }
}

function notifyMeshChange(mesh: HTMLElement, state: MeshState): void {
  updateMeshDiagnostics(mesh, state);
  notifyOwningScene(mesh);
}

function updateMeshDiagnostics(mesh: HTMLElement, state: MeshState): void {
  reportError(mesh, 'mesh-geometry', state.geometryError && 'Mesh geometry arrays are invalid.');
  reportWarning(
    mesh,
    'mesh-texture-without-uvs',
    !!state.texture && !state.geometry.uvs && 'Mesh texture ignored because UVs are absent.'
  );
  reportError(mesh, 'mesh-texture-capture', state.textureError && 'Mesh texture capture failed.');
}

function takeGeometryUploadHistory(state: MeshState, consume: boolean) {
  const baseVersions: Partial<Record<meshData.MeshGeometryAttribute, number>> = {};
  const ranges: meshData.MeshGeometryUploadRange[] = [];
  for (const attribute of MESH_GEOMETRY_ATTRIBUTES) {
    const pending = state.pendingGeometryUploads[attribute];
    const snapshot = consume ? pending?.drain() : pending?.snapshot();
    if (!snapshot) continue;
    baseVersions[attribute] = snapshot.baseVersion;
    for (const range of snapshot.ranges) ranges.push({ ...range, attribute });
  }
  return { geometryUploadBaseVersions: baseVersions, geometryUploadRanges: ranges };
}

function getPendingGeometryUploadJournal(
  state: MeshState,
  attribute: meshData.MeshGeometryAttribute
): VersionedRangeJournal {
  return (state.pendingGeometryUploads[attribute] ??= new VersionedRangeJournal());
}

function recordGeometryUpload(
  state: MeshState,
  attribute: meshData.MeshGeometryAttribute,
  ranges: readonly RangeInterval[]
): void {
  const version = state.attributeVersions[attribute];
  getPendingGeometryUploadJournal(state, attribute).record({ baseVersion: version - 1, version, ranges });
}

function assertPublishSource(
  attribute: meshData.MeshGeometryAttribute,
  source: Float32Array | Uint32Array | null,
  snapshot: Float32Array | Uint32Array | null
): void {
  if (source !== null && !(source instanceof meshGeometryArrayType(attribute)))
    throw new TypeError(`Mesh ${attribute} must use its declared typed array.`);
  if (source && snapshot && source.length !== snapshot.length) {
    throw new RangeError(`Mesh ${attribute} publication cannot change geometry capacity.`);
  }
}

function assertGeometryPublishRange(start: number, count: number, capacity: number): void {
  if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 0 || start + count > capacity) {
    throw new RangeError('Mesh geometry publication range must be nonnegative and within capacity.');
  }
}

function advanceTopology(state: MeshState, publicationCount = 1): void {
  state.pendingGeometryUploads = {};
  state.topologyVersion += publicationCount;
}
