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
import { MESH_GEOMETRY, MESH_TEXTURE_CAPTURE, MESH_TEXTURE_WITHOUT_UVS } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { scenePlatform } from '../../gpu/platform.js';
import { assertSynchronousCapture, SynchronousCaptureLimitError } from '../../rendering/capture.js';
import {
  createPreparationContext,
  PREPARATION_CHUNK_SIZE,
  runPreparation,
  runPreparationSync
} from '../../rendering/preparation.js';
import type { RangeInterval } from '../../structures/range-interval.js';
import { Registration } from '../../structures/registration.js';
import { VersionedRangeJournal } from '../../structures/versioned-range-journal.js';
import { notifyOwningBodyPart } from '../body/part-notifications.js';
import { getLayerShading, getLayerInstances, getLayerCount } from '../markers/layer-state.js';
import { readMeshGeometry, meshGeometryScalarCount, type CapturedMeshGeometry } from './capture.js';
import {
  MESH_GEOMETRY_ATTRIBUTES,
  MESH_GEOMETRY_WIDTHS,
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
import {
  createConstructedMeshRenderData,
  createMeshGeometryAttributeVersions,
  type MeshGeometryAttribute,
  type MeshGeometryUploadRange,
  type MeshRenderData
} from './render-data.js';
import type { SceneMeshGeometry } from './types.js';

interface MeshGeometryPublication {
  readonly attribute: MeshGeometryAttribute;
  readonly count?: number;
  readonly source: Float32Array | Uint32Array | null;
  readonly start?: number;
}

export type SceneTextureCaptureResult =
  | { readonly status: 'applied' }
  | { readonly status: 'failed' }
  | { readonly status: 'superseded' };

type MeshGeometryReplacement = { -readonly [Key in keyof MeshGeometryInput]: MeshGeometryInput[Key] };

interface MeshState extends MeshGeometryReplacement {
  alphaSummary: AlphaSummary;
  readonly attributeVersions: Record<MeshGeometryAttribute, number>;
  texture: ImageBitmap | null;
  textureError: boolean;
  textureRequest: number;
  color: RGBA;
  version: number;
  topologyVersion: number;
  geometryError: boolean;
  readonly sharedAttributes: Set<MeshGeometryAttribute>;
  readonly pendingCopies: Map<MeshGeometryAttribute, PendingGeometryCopy>;
  readonly pendingGeometryUploads: Map<MeshGeometryAttribute, VersionedRangeJournal>;
}

interface PendingGeometryCopy extends MeshGeometryCopy {
  version: number;
  alphaSummary: AlphaSummary;
  readonly uploads: VersionedRangeJournal;
}

interface PreparedGeometryPublication {
  readonly attribute: MeshGeometryAttribute;
  readonly byteOffset: number;
  readonly byteSize: number;
  readonly values: Float32Array | Uint32Array;
  readonly snapshot: Float32Array | Uint32Array;
  readonly replacement?: Float32Array | Uint32Array;
  readonly recordCount: number;
}

interface GeometryReplacementUpdate {
  readonly alphaSummary?: AlphaSummary;
  readonly captured: MeshGeometryReplacement;
  readonly changedAttributes: readonly MeshGeometryAttribute[];
  readonly invalid: boolean;
  readonly state: MeshState;
}

const EMPTY_GEOMETRY: MeshGeometryInput = { colors: null, indices: null, normals: null, positions: null, uvs: null };
const states = new Registration<HTMLElement, MeshState>('Element is not a registered scene mesh.');

export function registerMeshLayer(mesh: HTMLElement): void {
  states.set(mesh, {
    alphaSummary: EMPTY_ALPHA_SUMMARY,
    attributeVersions: createMeshGeometryAttributeVersions(),
    ...EMPTY_GEOMETRY,
    texture: null,
    textureError: false,
    textureRequest: 0,
    color: [1, 1, 1, 1],
    version: 0,
    topologyVersion: 0,
    geometryError: false,
    sharedAttributes: new Set(),
    pendingCopies: new Map(),
    pendingGeometryUploads: new Map()
  });
}

export function getMeshRenderData(mesh: HTMLElement): MeshRenderData {
  return createMeshRenderData(mesh, false);
}

function createMeshRenderData(mesh: HTMLElement, consumeUploads: boolean): MeshRenderData {
  const state = states.require(mesh);
  shareGeometry(state);
  const markerSource = getLayerInstances(mesh);
  const markerCount = getLayerCount(mesh);
  const hasChildren = mesh.children.length > 0;
  const uploads = takeGeometryUploadHistory(state, consumeUploads);
  return createConstructedMeshRenderData({
    alphaSummary: state.alphaSummary,
    color: state.color,
    colors: state.colors,
    geometryError: state.geometryError || state.textureError,
    geometryUploadBaseVersions: uploads.baseVersions,
    geometryUploadRanges: uploads.ranges,
    geometryVersions: { ...state.attributeVersions },
    identityInstance: markerSource === null && !hasChildren && markerCount === undefined,
    indices: state.indices,
    normals: state.normals,
    positions: state.positions,
    shading: getLayerShading(mesh),
    texture: state.texture,
    topologyVersion: state.topologyVersion,
    uvs: state.uvs,
    version: state.version
  });
}
export function isMeshLayerRegistered(mesh: HTMLElement): boolean {
  return states.has(mesh);
}
export function takeMeshLayerRenderData(mesh: HTMLElement): MeshRenderData {
  return createMeshRenderData(mesh, true);
}

/** Captured geometry for body compilation; null while empty or invalid. */
export function getMeshPartGeometry(mesh: HTMLElement): SceneMeshGeometry | null {
  const state = states.require(mesh);
  if (state.geometryError || !state.positions) return null;
  shareGeometry(state);
  return { ...getCurrentGeometry(state), positions: state.positions };
}

export function hasMeshTexture(mesh: HTMLElement): boolean {
  return states.require(mesh).texture !== null;
}

export function setMeshGeometryProperty(mesh: HTMLElement, name: MeshGeometryAttribute, value: unknown): void {
  const state = states.require(mesh);
  const next = getCurrentGeometry(state);
  const error = `${name} must be the specified typed array or null.`;
  if (name === 'indices') {
    if (value !== null && !(value instanceof Uint32Array)) throw new TypeError(error);
    next.indices = value;
  } else {
    if (value !== null && !(value instanceof Float32Array)) throw new TypeError(error);
    next[name] = value;
  }
  assertSynchronousCapture(meshGeometryScalarCount(next), 'geometry');
  state.pendingCopies.delete(name);
  flushGeometryCopies(mesh, state);
  replaceMeshGeometryAttributes(mesh, next, [name]);
}

/** Validates and captures one complete mesh geometry generation. */
export function replaceMeshGeometry(mesh: HTMLElement, input: unknown): void {
  replaceMeshGeometryAttributes(mesh, input, MESH_GEOMETRY_ATTRIBUTES);
}

/** Installs a complete private capture without rescanning its validated arrays. */
export function applyCapturedMeshGeometry(mesh: HTMLElement, capture: CapturedMeshGeometry): void {
  const state = states.require(mesh);
  const update = {
    captured: capture.geometry,
    changedAttributes: MESH_GEOMETRY_ATTRIBUTES,
    invalid: false,
    state,
    alphaSummary: capture.alphaSummary
  };
  installGeometryReplacement(mesh, update, true);
}

/** Captures and validates one changed range, detaching shared snapshots only before mutation. */
export function publishMeshGeometry(mesh: HTMLElement, publication: MeshGeometryPublication): 'applied' | 'pending' {
  const state = states.require(mesh);
  const prepared = prepareGeometryPublication(state, publication);
  if (queueGeometryCopy(mesh, state, prepared)) return 'pending';
  applyGeometryPublication(state, prepared);
  state.geometryError = false;
  state.version += 1;
  state.attributeVersions[prepared.attribute] += 1;
  if (prepared.attribute === 'indices') {
    advanceTopology(state);
  } else {
    queuePublishedGeometryUpload(state, prepared);
  }
  updateMeshDiagnostics(mesh, state);
  notifyOwningScene(mesh);
  return 'applied';
}

function replaceMeshGeometryAttributes(
  mesh: HTMLElement,
  input: unknown,
  changedAttributes: readonly MeshGeometryAttribute[]
): void {
  const state = states.require(mesh);
  const { captured, invalid } = captureGeometryReplacement(input);
  const topologyChanged = changedAttributes.includes('indices') || topologyHasChanged(state, captured);
  installGeometryReplacement(mesh, { captured, changedAttributes, invalid, state }, topologyChanged);
}

function installGeometryReplacement(
  mesh: HTMLElement,
  { captured, changedAttributes, invalid, state, alphaSummary }: GeometryReplacementUpdate,
  topologyChanged: boolean
): void {
  Object.assign(state, captured);
  state.alphaSummary = alphaSummary ?? summarizeRGBAAlpha(captured.colors);
  state.geometryError = invalid;
  state.sharedAttributes.clear();
  state.pendingCopies.clear();
  state.version += 1;
  for (const attribute of changedAttributes) state.attributeVersions[attribute] += 1;
  if (topologyChanged) {
    advanceTopology(state);
  } else {
    for (const attribute of changedAttributes) queueFullGeometryUpload(state, attribute, captured[attribute]);
  }
  updateMeshDiagnostics(mesh, state);
  notifyOwningScene(mesh);
}

function prepareGeometryPublication(
  state: MeshState,
  publication: MeshGeometryPublication
): PreparedGeometryPublication {
  const { attribute, source, start = 0, count } = publication;
  const snapshot = state[attribute];
  assertPublishSource(attribute, source, snapshot);
  if (!source || !snapshot) throw new DOMException(`Mesh ${attribute} geometry is unavailable.`, 'InvalidStateError');
  const width = MESH_GEOMETRY_WIDTHS[attribute];
  const capacity = source.length / width;
  const recordCount = count ?? capacity - start;
  assertGeometryPublishRange(start, recordCount, capacity);
  const scalarCount = recordCount * width;
  const scalarStart = start * width;
  const range = source.subarray(scalarStart, scalarStart + scalarCount);
  const values = attribute === 'indices' ? new Uint32Array(range) : new Float32Array(range);
  const replacement = state.geometryError
    ? validateGeometryRepair(state, { attribute, snapshot, values, scalarStart })
    : undefined;
  if (!state.geometryError) validateMeshGeometryRange(attribute, values, (state.positions?.length ?? 0) / 3);
  return {
    attribute,
    byteOffset: scalarStart * source.BYTES_PER_ELEMENT,
    byteSize: scalarCount * source.BYTES_PER_ELEMENT,
    values,
    snapshot,
    replacement,
    recordCount
  };
}

function validateGeometryRepair(
  state: MeshState,
  range: {
    readonly attribute: MeshGeometryAttribute;
    readonly snapshot: Float32Array | Uint32Array;
    readonly values: Float32Array | Uint32Array;
    readonly scalarStart: number;
  }
): Float32Array | Uint32Array {
  const candidate = range.snapshot.slice();
  candidate.set(range.values, range.scalarStart);
  const geometry = getCurrentGeometry(state);
  Reflect.set(geometry, range.attribute, candidate);
  validateMeshGeometry(geometry);
  return candidate;
}

function applyGeometryPublication(state: MeshState, prepared: PreparedGeometryPublication): void {
  if (prepared.values.length === 0 && !prepared.replacement) return;
  const { attribute, snapshot } = prepared;
  const target = prepared.replacement ?? (state.sharedAttributes.has(attribute) ? snapshot.slice() : snapshot);
  const start = prepared.byteOffset / target.BYTES_PER_ELEMENT;
  state.alphaSummary = updatePublicationAlpha(state.alphaSummary, snapshot, prepared);
  target.set(prepared.values, start);
  Reflect.set(state, attribute, target);
  state.sharedAttributes.delete(attribute);
}

function updatePublicationAlpha(
  summary: AlphaSummary,
  previous: Float32Array | Uint32Array,
  { attribute, byteOffset, recordCount, values }: PreparedGeometryPublication
): AlphaSummary {
  if (attribute !== 'colors' || recordCount === 0) return summary;
  const span = { stride: 4, count: recordCount, opaqueValue: 1 } as const;
  return replaceAlphaSummary(
    summary,
    summarizeAlpha({ ...span, offset: byteOffset / Float32Array.BYTES_PER_ELEMENT + 3, values: previous }),
    summarizeAlpha({ ...span, offset: 3, values })
  );
}

function shareGeometry(state: MeshState): void {
  for (const attribute of MESH_GEOMETRY_ATTRIBUTES) {
    if (state[attribute]) state.sharedAttributes.add(attribute);
  }
}

function queueGeometryCopy(mesh: HTMLElement, state: MeshState, prepared: PreparedGeometryPublication): boolean {
  const { attribute, snapshot } = prepared;
  let pending = state.pendingCopies.get(attribute);
  if (!pending) {
    if (
      prepared.replacement ||
      prepared.values.length === 0 ||
      !state.sharedAttributes.has(attribute) ||
      snapshot.length <= PREPARATION_CHUNK_SIZE
    )
      return false;
    pending = {
      ...createMeshGeometryCopy(snapshot),
      alphaSummary: state.alphaSummary,
      version: state.attributeVersions[attribute],
      uploads: new VersionedRangeJournal()
    };
    state.pendingCopies.set(attribute, pending);
    scheduleGeometryCopy(mesh, state, { attribute, pending });
  }
  const start = prepared.byteOffset / pending.target.BYTES_PER_ELEMENT;
  prepareMeshGeometryCopyRange(pending, start, prepared.values.length);
  pending.alphaSummary = updatePublicationAlpha(pending.alphaSummary, pending.target, prepared);
  pending.target.set(prepared.values, start);
  pending.uploads.record({
    baseVersion: pending.version,
    version: ++pending.version,
    ranges: prepared.recordCount > 0 ? [{ offset: prepared.byteOffset, size: prepared.byteSize }] : []
  });
  return true;
}

function scheduleGeometryCopy(
  mesh: HTMLElement,
  state: MeshState,
  job: { readonly attribute: MeshGeometryAttribute; readonly pending: PendingGeometryCopy }
): void {
  const { attribute, pending } = job;
  const context = createPreparationContext(() => state.pendingCopies.get(attribute) === pending);
  void runPreparation(finishMeshGeometryCopy(pending), context)
    .then(result => {
      if (result && context.isCurrent()) {
        commitGeometryCopy(mesh, state, attribute);
        updateMeshDiagnostics(mesh, state);
        notifyOwningBodyPart(mesh);
      }
    })
    .catch(() => {
      if (!context.isCurrent()) return;
      state.pendingCopies.delete(attribute);
      diagnosticReporterService.update(mesh, MESH_GEOMETRY, {
        active: true,
        message: 'Unable to prepare published mesh geometry.'
      });
    });
}

function commitGeometryCopy(mesh: HTMLElement, state: MeshState, attribute: MeshGeometryAttribute): void {
  const pending = state.pendingCopies.get(attribute);
  if (!pending) return;
  state.pendingCopies.delete(attribute);
  Reflect.set(state, attribute, pending.target);
  state.sharedAttributes.delete(attribute);
  const publicationCount = pending.version - state.attributeVersions[attribute];
  state.version += publicationCount;
  state.attributeVersions[attribute] = pending.version;
  if (attribute === 'colors') state.alphaSummary = pending.alphaSummary;
  if (attribute === 'indices') {
    advanceTopology(state, publicationCount);
  } else {
    const uploads = pending.uploads.snapshot();
    if (uploads) getPendingGeometryUploadJournal(state, attribute).record(uploads);
  }
  notifyOwningScene(mesh);
}

function flushGeometryCopies(mesh: HTMLElement, state: MeshState): void {
  for (const [attribute, pending] of state.pendingCopies) {
    runPreparationSync(finishMeshGeometryCopy(pending));
    commitGeometryCopy(mesh, state, attribute);
  }
}

function queuePublishedGeometryUpload(state: MeshState, prepared: PreparedGeometryPublication): void {
  recordGeometryUpload(
    state,
    prepared.attribute,
    prepared.recordCount > 0 ? [{ offset: prepared.byteOffset, size: prepared.byteSize }] : []
  );
}

function captureGeometryReplacement(input: unknown): {
  readonly captured: MeshGeometryReplacement;
  readonly invalid: boolean;
} {
  let captured = EMPTY_GEOMETRY;
  try {
    captured = captureGeometry(input);
    validateMeshGeometry(captured);
    return { captured, invalid: false };
  } catch (error) {
    if (error instanceof SynchronousCaptureLimitError) throw error;
    return { captured, invalid: true };
  }
}

export async function captureMeshTexture(
  mesh: HTMLElement,
  source: ImageBitmap | null
): Promise<SceneTextureCaptureResult> {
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
  updateMeshDiagnostics(mesh, state);
  notifyOwningScene(mesh);
  return Object.freeze({ status: captured === undefined ? 'failed' : 'applied' });
}

async function captureTextureSource(source: ImageBitmap): Promise<ImageBitmap | undefined> {
  try {
    return await scenePlatform.captureImageBitmap(source);
  } catch {
    return undefined;
  }
}

export function setMeshColor(mesh: HTMLElement, source: string): void {
  const color = parseCSSColor(source);
  const state = states.require(mesh);
  if (!color) {
    state.color = [1, 1, 1, 1];
    notifyOwningScene(mesh);
    return;
  }
  state.color = color;
  state.version += 1;
  notifyOwningScene(mesh);
}

function updateMeshDiagnostics(mesh: HTMLElement, state: MeshState): void {
  diagnosticReporterService.update(mesh, MESH_GEOMETRY, {
    active: state.geometryError,
    message: 'Mesh geometry arrays are invalid.'
  });
  diagnosticReporterService.update(mesh, MESH_TEXTURE_WITHOUT_UVS, {
    active: !!state.texture && !state.uvs,
    message: 'Mesh texture ignored because UVs are absent.',
    severity: 'warning'
  });
  diagnosticReporterService.update(mesh, MESH_TEXTURE_CAPTURE, {
    active: state.textureError,
    message: 'Mesh texture capture failed.'
  });
}

function captureGeometry(input: unknown): MeshGeometryReplacement {
  const geometry = readMeshGeometry(input);
  assertSynchronousCapture(meshGeometryScalarCount(geometry), 'geometry');
  return {
    colors: captureFloatGeometryArray(geometry.colors),
    indices: captureIndexGeometryArray(geometry.indices),
    normals: captureFloatGeometryArray(geometry.normals),
    positions: captureFloatGeometryArray(geometry.positions),
    uvs: captureFloatGeometryArray(geometry.uvs)
  };
}

function captureFloatGeometryArray(value: Float32Array | null): Float32Array | null {
  return value === null ? null : new Float32Array(value);
}

function captureIndexGeometryArray(value: Uint32Array | null): Uint32Array | null {
  return value === null ? null : new Uint32Array(value);
}

function takeGeometryUploadHistory(
  state: MeshState,
  consume: boolean
): {
  readonly baseVersions: Partial<Record<MeshGeometryAttribute, number>>;
  readonly ranges: MeshGeometryUploadRange[];
} {
  const baseVersions: Partial<Record<MeshGeometryAttribute, number>> = {};
  const ranges: MeshGeometryUploadRange[] = [];
  for (const attribute of MESH_GEOMETRY_ATTRIBUTES) {
    const pending = state.pendingGeometryUploads.get(attribute);
    const snapshot = consume ? pending?.drain() : pending?.snapshot();
    if (!snapshot) continue;
    baseVersions[attribute] = snapshot.baseVersion;
    for (const range of snapshot.ranges) ranges.push({ ...range, attribute });
  }
  return { baseVersions, ranges };
}

function getPendingGeometryUploadJournal(state: MeshState, attribute: MeshGeometryAttribute): VersionedRangeJournal {
  let journal = state.pendingGeometryUploads.get(attribute);
  if (!journal) {
    journal = new VersionedRangeJournal();
    state.pendingGeometryUploads.set(attribute, journal);
  }
  return journal;
}

function queueFullGeometryUpload(
  state: MeshState,
  attribute: MeshGeometryAttribute,
  source: Float32Array | Uint32Array | null
): void {
  if (!source) {
    state.pendingGeometryUploads.delete(attribute);
    return;
  }
  recordGeometryUpload(state, attribute, [{ offset: 0, size: source.byteLength }]);
}

function recordGeometryUpload(
  state: MeshState,
  attribute: MeshGeometryAttribute,
  ranges: readonly RangeInterval[]
): void {
  const version = state.attributeVersions[attribute];
  getPendingGeometryUploadJournal(state, attribute).record({ baseVersion: version - 1, version, ranges });
}

function assertPublishSource(
  attribute: MeshGeometryAttribute,
  source: Float32Array | Uint32Array | null,
  snapshot: Float32Array | Uint32Array | null
): void {
  const validType = attribute === 'indices' ? source instanceof Uint32Array : source instanceof Float32Array;
  if (!validType && source !== null) throw new TypeError(`Mesh ${attribute} must use its declared typed array.`);
  if (source !== null && snapshot !== null && source.length !== snapshot.length) {
    throw new RangeError(`Mesh ${attribute} publication cannot change geometry capacity.`);
  }
}

function assertGeometryPublishRange(start: number, count: number, capacity: number): void {
  if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 0 || start + count > capacity) {
    throw new RangeError('Mesh geometry publication range must be nonnegative and within capacity.');
  }
}

function getCurrentGeometry(state: MeshState): MeshGeometryReplacement {
  return {
    colors: state.colors,
    indices: state.indices,
    normals: state.normals,
    positions: state.positions,
    uvs: state.uvs
  };
}

function advanceTopology(state: MeshState, publicationCount = 1): void {
  state.pendingGeometryUploads.clear();
  state.topologyVersion += publicationCount;
}

function topologyHasChanged(previous: MeshGeometryInput, next: MeshGeometryInput): boolean {
  return (
    (previous.positions?.length ?? 0) !== (next.positions?.length ?? 0) ||
    previous.uvs?.length !== next.uvs?.length ||
    usesIndexedFlatNormals(previous) !== usesIndexedFlatNormals(next) ||
    !sameIndices(previous.indices, next.indices)
  );
}

function usesIndexedFlatNormals({ indices, normals }: MeshGeometryInput): boolean {
  return indices !== null && normals === null;
}

function sameIndices(previous: Uint32Array | null, next: Uint32Array | null): boolean {
  if (previous === next) return true;
  if (previous === null || next === null || previous.length !== next.length) return false;
  for (let index = 0; index < previous.length; index += 1) {
    if (previous[index] !== next[index]) return false;
  }
  return true;
}
