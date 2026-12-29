// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { FEATURE_ID_MAP_INVALID } from '../diagnostics/errors.js';
import { diagnosticReporterService } from '../diagnostics/reporter.service.js';
import { BitArray } from '../structures/bit-array.js';
import { Registration } from '../structures/registration.js';

/** Maps logical source records to stable, application-owned uint32 identities. */
export interface SceneFeatureIdMap {
  /** Scene copies these producer values when an application assigns the property. */
  readonly values: Uint32Array;
  /** First value index. Defaults to zero. */
  readonly offset?: number;
  /** Value-index distance between mapped groups. Defaults to one. */
  readonly stride?: number;
  /** Number of consecutive logical targets that share a value. Defaults to one. */
  readonly repeat?: number;
  /** LSB-first validity bits. Omit to make every mapped value valid. */
  readonly validity?: Uint8Array;
}

/**
 * Stable identities assigned to a source's logical pick targets. A number
 * broadcasts to every target, an array maps directly by target index, and a
 * descriptor maps target i from offset + floor(i / repeat) * stride.
 */
export type SceneFeatureIds = number | Uint32Array | SceneFeatureIdMap;

export type SceneFeatureIdSnapshot =
  | { readonly kind: 'scalar'; readonly value: number }
  | { readonly kind: 'direct'; readonly values: Uint32Array; readonly validity?: BitArray }
  | {
      readonly kind: 'map';
      readonly values: Uint32Array;
      readonly offset: number;
      readonly stride: number;
      readonly repeat: number;
      readonly validity?: BitArray;
    };

type MutableSceneFeatureIdSnapshot = Extract<SceneFeatureIdSnapshot, { kind: 'direct' }> & {
  readonly validity: BitArray;
};

interface FeatureIdSourceState {
  readonly capacity: number;
  mutableSnapshot?: MutableSceneFeatureIdSnapshot;
  publishedSnapshot?: SceneFeatureIdSnapshot;
  publishedVersion: number;
  version: number;
  workingSnapshot?: SceneFeatureIdSnapshot;
}

const states = new Registration<object, FeatureIdSourceState>('Object is not a registered feature ID source.');

/** Registers a record source and indexes its identities by logical record. */
export function registerSceneFeatureIdSource(source: object, capacity: number): void {
  if (!Number.isSafeInteger(capacity) || capacity < 0) {
    throw new RangeError('Feature ID source capacity must be a nonnegative safe integer.');
  }
  states.set(source, { capacity, publishedVersion: -1, version: 0 });
}

/** Returns a producer-safe copy of the source's current unpublished identity mapping. */
export function getSceneFeatureIds(source: object): SceneFeatureIds | null {
  const snapshot = states.require(source).workingSnapshot;
  return snapshot ? copySnapshotAsFeatureIds(snapshot) : null;
}

/** Captures producer-owned values into a new unpublished identity generation. */
export function setSceneFeatureIds(source: object, featureIds: SceneFeatureIds | null): void {
  const state = states.require(source);
  state.workingSnapshot = featureIds === null ? undefined : captureFeatureIds(featureIds);
  state.mutableSnapshot = undefined;
  state.version += 1;
}

/** Returns one current record identity without publishing it. */
export function getSceneFeatureId(source: object, index: number): number | undefined {
  const state = states.require(source);
  assertFeatureIndex(index, state.capacity);
  return resolveSceneFeatureId(state.workingSnapshot, index);
}

/** Sets or clears one current record identity without changing packed geometry bytes. */
export function setSceneFeatureId(source: object, index: number, featureId: number | undefined): void {
  const state = states.require(source);
  assertFeatureIndex(index, state.capacity);
  if (featureId !== undefined) assertSceneFeatureId(featureId, 'Feature ID');
  const previous = resolveSceneFeatureId(state.workingSnapshot, index);
  if (previous === featureId) return;
  const { validity, values } = materializeDenseState(state);
  if (featureId !== undefined) values[index] = featureId;
  validity.set(index, featureId !== undefined);
  state.version += 1;
}

/** Publishes one immutable identity generation for all consumers of a source. */
export function publishSceneFeatureIds(source: object): void {
  const state = states.require(source);
  if (state.publishedVersion === state.version) return;
  const mutable = state.mutableSnapshot;
  state.publishedSnapshot = mutable
    ? Object.freeze({ kind: 'direct', values: new Uint32Array(mutable.values), validity: mutable.validity.clone() })
    : state.workingSnapshot;
  state.publishedVersion = state.version;
}

/** Reads the published mapping into a render frame and updates coverage diagnostics. */
export function takeSceneFeatureIdSnapshot(
  source: object | null | undefined,
  targetCount: number,
  diagnosticElement?: HTMLElement
): SceneFeatureIdSnapshot | undefined {
  const snapshot = source ? states.get(source)?.publishedSnapshot : undefined;
  updateCoverageDiagnostic(snapshot, targetCount, diagnosticElement);
  return snapshot;
}

/** Resolves one logical target without expanding compressed mappings or allocating lookup objects. */
export function resolveSceneFeatureId(
  snapshot: SceneFeatureIdSnapshot | undefined,
  targetIndex: number
): number | undefined {
  if (!snapshot || !Number.isInteger(targetIndex) || targetIndex < 0) return undefined;
  if (snapshot.kind === 'scalar') return snapshot.value;
  const valueIndex =
    snapshot.kind === 'direct'
      ? targetIndex
      : snapshot.offset + Math.floor(targetIndex / snapshot.repeat) * snapshot.stride;
  if (valueIndex >= snapshot.values.length || (snapshot.validity && !snapshot.validity.get(valueIndex)))
    return undefined;
  return snapshot.values[valueIndex];
}

export function assertSceneFeatureId(value: number, name = 'Feature ID'): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new RangeError(`${name} must be an unsigned 32-bit integer.`);
  }
}

function captureFeatureIds(source: unknown): SceneFeatureIdSnapshot {
  if (typeof source === 'number') {
    assertSceneFeatureId(source);
    return Object.freeze({ kind: 'scalar', value: source });
  }
  if (source instanceof Uint32Array) {
    return Object.freeze({ kind: 'direct', values: captureValues(source) });
  }
  if (typeof source !== 'object' || source === null) {
    throw new TypeError('Feature IDs must be a uint32 ID, Uint32Array, descriptor, or null.');
  }
  return captureMap(source);
}

function captureMap(source: object): SceneFeatureIdSnapshot {
  const values: unknown = Reflect.get(source, 'values');
  if (!(values instanceof Uint32Array)) {
    throw new TypeError('Feature ID map values must be a Uint32Array.');
  }
  const offset = optionalIndex(Reflect.get(source, 'offset'), 'Feature ID map offset', 0);
  const stride = optionalIndex(Reflect.get(source, 'stride'), 'Feature ID map stride', 1);
  const repeat = optionalIndex(Reflect.get(source, 'repeat'), 'Feature ID map repeat', 1);
  const validity: unknown = Reflect.get(source, 'validity');
  if (validity !== undefined) {
    if (!(validity instanceof Uint8Array)) {
      throw new TypeError('Feature ID map validity must be a Uint8Array.');
    }
    if (validity.byteLength < Math.ceil(values.length / 8)) {
      throw new RangeError('Feature ID map validity must contain one bit for every value.');
    }
  }
  return Object.freeze({
    kind: 'map',
    values: captureValues(values),
    offset,
    stride,
    repeat,
    ...(validity === undefined ? {} : { validity: captureValidity(validity, values.length) })
  });
}

function captureValues(values: Uint32Array): Uint32Array {
  try {
    return new Uint32Array(values);
  } catch {
    throw new TypeError('Feature ID values must have readable storage.');
  }
}

function captureValidity(validity: Uint8Array, valueCount: number): BitArray {
  try {
    return new BitArray(valueCount, validity);
  } catch {
    throw new TypeError('Feature ID validity must have readable storage.');
  }
}

function copySnapshotAsFeatureIds(snapshot: SceneFeatureIdSnapshot): SceneFeatureIds {
  if (snapshot.kind === 'scalar') return snapshot.value;
  if (snapshot.kind === 'direct') {
    const { validity } = snapshot;
    if (validity === undefined) return new Uint32Array(snapshot.values);
    return { values: new Uint32Array(snapshot.values), validity: validity.toBytes() };
  }
  return {
    values: new Uint32Array(snapshot.values),
    offset: snapshot.offset,
    stride: snapshot.stride,
    repeat: snapshot.repeat,
    ...(snapshot.validity === undefined ? {} : { validity: snapshot.validity.toBytes() })
  };
}

function materializeDenseState(state: FeatureIdSourceState): MutableSceneFeatureIdSnapshot {
  if (state.mutableSnapshot) return state.mutableSnapshot;
  const values = new Uint32Array(state.capacity);
  const validity = new BitArray(state.capacity);
  for (let index = 0; index < state.capacity; index += 1) {
    const featureId = resolveSceneFeatureId(state.workingSnapshot, index);
    if (featureId === undefined) continue;
    values[index] = featureId;
    validity.set(index, true);
  }
  const snapshot = Object.freeze({ kind: 'direct' as const, values, validity });
  state.mutableSnapshot = snapshot;
  state.workingSnapshot = snapshot;
  return snapshot;
}

function optionalIndex(value: unknown, name: string, minimum: 0 | 1): number {
  if (value === undefined) return minimum;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${name} must be ${minimum === 0 ? 'a nonnegative' : 'a positive'} safe integer.`);
  }
  return value;
}

function snapshotCoversTargets(snapshot: SceneFeatureIdSnapshot, targetCount: number): boolean {
  if (snapshot.kind === 'scalar' || targetCount === 0) return true;
  if (snapshot.kind === 'direct') return targetCount <= snapshot.values.length;
  const lastIndex = snapshot.offset + Math.floor((targetCount - 1) / snapshot.repeat) * snapshot.stride;
  return Number.isSafeInteger(lastIndex) && lastIndex < snapshot.values.length;
}

function updateCoverageDiagnostic(
  snapshot: SceneFeatureIdSnapshot | undefined,
  targetCount: number,
  element: HTMLElement | undefined
): void {
  if (!element) return;
  diagnosticReporterService.update(element, FEATURE_ID_MAP_INVALID, {
    active: snapshot !== undefined && !snapshotCoversTargets(snapshot, targetCount),
    message: 'Feature IDs do not cover every logical target in the source.',
    severity: 'warning'
  });
}

function assertFeatureIndex(index: number, capacity: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= capacity) {
    throw new RangeError('Feature ID index must identify a record within capacity.');
  }
}
