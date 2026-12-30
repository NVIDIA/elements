// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EMPTY_ALPHA_SUMMARY, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import { parseCSSColor, resolveSceneColor } from '../../color/color.js';
import type { SceneColor, RGBA } from '../../color/types.js';
import { getLocalOpacity } from '../../composition/frame/opacity.js';
import { composeModelTint } from '../../composition/model/tint.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { SnapshotCapture } from '../../rendering/capture.js';
import { runPreparation, runPreparationSync } from '../../rendering/preparation.js';
import { Registration } from '../../structures/registration.js';
import { markerLayers } from '../markers/layer-state.js';
import type { MeshGeometryInput } from '../mesh/geometry.js';
import { meshLayers } from '../mesh/layer-state.js';
import { createConstructedMeshRenderData, type MeshRenderData } from '../mesh/render-data.js';
import { isSceneBodyPart, SCENE_SHAPE_TAG } from '../registry.js';
import { compileNormalizedShapes, compileShapes, normalizeBodyShape, type NormalizedBodyShape } from './compile.js';
import {
  bodyGeometryWorkIsBounded,
  compileBodyGeometry,
  prepareBodyGeometry,
  type CompiledBodyGeometry
} from './geometry.js';
import { MAX_BODY_NODES } from './limits.js';
import { observeBodyParts } from './part-notifications.js';
import { normalizeBodyTransform } from './transform.js';
import type { SceneBodyGeometry, SceneBodyMeshNode } from './types.js';

interface BodyLayerState {
  readonly capture: SnapshotCapture;
  pendingInput?: 'children' | 'geometry';
  compiled: MeshGeometryInput & { readonly alphaSummary: AlphaSummary };
  geometry: SceneBodyGeometry | null;
  input: 'children' | 'geometry';
  tint: RGBA;
  ownTint: RGBA;
  geometryError: boolean;
  aggregateErrorPart?: HTMLElement;
  parts: ReadonlySet<HTMLElement>;
  topologyVersion: number;
  version: number;
}

const EMPTY_COMPILED_BODY = compileShapes([]);
const BODY_PREPARATION_CANCELLED = 'Body preparation cancelled.';
const states = new Registration<HTMLElement, BodyLayerState>('Element is not a registered scene body.');

export const bodyLayers = {
  register(layer: HTMLElement): void {
    states.set(layer, {
      capture: new SnapshotCapture(() => updatePreparationError(layer, true), BODY_PREPARATION_CANCELLED),
      compiled: { ...EMPTY_COMPILED_BODY, uvs: null, alphaSummary: EMPTY_ALPHA_SUMMARY },
      geometryError: false,
      geometry: [],
      input: 'children',
      parts: new Set(),
      tint: [1, 1, 1, 1],
      ownTint: [1, 1, 1, 1],
      topologyVersion: 0,
      version: 0
    });
    observeBodyParts(layer, () => recompileDeclarative(layer, states.require(layer)));
  },

  connect(layer: HTMLElement): void {
    bodyLayers.refreshTint(layer);
    recompileDeclarative(layer, states.require(layer));
  },

  disconnect(layer: HTMLElement): void {
    cancelBodyPreparation(states.require(layer));
  },

  /** Captures geometry before replacing its input authority. */
  setGeometry(layer: HTMLElement, geometry: SceneBodyGeometry | null): 'applied' | 'pending' {
    const state = states.require(layer);
    if (geometry === null) {
      restoreDeclarativeGeometry(layer, state);
      return 'applied';
    }
    return compileBodyInput(layer, state, { input: 'geometry', geometry });
  },

  getLoadComplete(layer: HTMLElement): Promise<void> {
    return states.require(layer).capture.complete;
  },

  /** Current resolved data; renderer captures have separate ownership. */
  getGeometry: states.select('geometry'),

  /** Updates the shader color factor without recompiling captured geometry. */
  setTint(layer: HTMLElement, tint: SceneColor): void {
    const color = resolveSceneColor(tint);
    const state = states.require(layer);
    state.ownTint = color;
    bodyLayers.refreshTint(layer);
  },

  refreshTint(layer: HTMLElement): void {
    const state = states.require(layer);
    state.tint = composeModelTint(layer, state.ownTint);
    state.version += 1;
    notifyOwningScene(layer);
  },

  ...states.readers(captureRenderData)
};

function restoreDeclarativeGeometry(layer: HTMLElement, state: BodyLayerState): void {
  cancelBodyPreparation(state);
  updatePreparationError(layer, false);
  state.input = 'children';
  state.geometry = null;
  recompileDeclarative(layer, state);
  notifyOwningScene(layer);
}

function cancelBodyPreparation(state: BodyLayerState): void {
  state.capture.cancel();
  state.pendingInput = undefined;
}

interface PreparedBody {
  readonly geometry: SceneBodyGeometry;
  readonly compiled: CompiledBodyGeometry;
}

type BodyPreparation =
  | { readonly input: 'children'; readonly geometry?: SceneBodyGeometry }
  | {
      readonly input: 'geometry';
      readonly geometry: SceneBodyGeometry;
    };

function scheduleBodyPreparation(layer: HTMLElement, { input, geometry }: BodyPreparation): void {
  const state = states.require(layer);
  state.pendingInput = input;
  const pending = state.capture.run(
    async context => {
      const source =
        geometry ?? (await runPreparation(readDeclarativeParts(deferredBodyParts(layer), state), context))?.geometry;
      if (!source) return undefined;
      const compiled = await prepareBodyGeometry(source, context);
      return compiled ? { geometry: source, compiled } : undefined;
    },
    {
      publish(prepared) {
        if (!prepared) throw new DOMException(BODY_PREPARATION_CANCELLED, 'AbortError');
        publishCompiledGeometry(layer, prepared, input);
      }
    }
  );
  const clearPendingInput = () => {
    if (state.capture.complete === pending) state.pendingInput = undefined;
  };
  void pending.then(clearPendingInput, clearPendingInput);
}

function* deferredBodyParts(layer: HTMLElement): Generator<HTMLElement | null> {
  if (layer.children.length > MAX_BODY_NODES) throw new RangeError('body geometry exceeds its node limit.');
  for (const child of layer.children) yield isPartElement(child) ? child : null;
}

type PartGeometry = NormalizedBodyShape | SceneBodyMeshNode;

interface DeclarativeParts {
  readonly geometry: PartGeometry[];
  readonly lastValidPart?: HTMLElement;
}

function* readDeclarativeParts(
  children: Iterable<HTMLElement | null>,
  state: BodyLayerState
): Generator<void, DeclarativeParts> {
  const geometry: PartGeometry[] = [];
  const parts = new Set<HTMLElement>();
  let lastValidPart: HTMLElement | undefined;
  let count = 0;
  for (const part of children) {
    if (part) {
      parts.add(part);
      const node = readPart(part);
      lastValidPart = node === null ? lastValidPart : part;
      if (node) geometry.push(node);
    }
    if (++count % 64 === 0) yield;
  }
  clearDepartedParts(state, parts);
  return { geometry, lastValidPart };
}

function publishCompiledGeometry(layer: HTMLElement, prepared: PreparedBody, input: BodyLayerState['input']): void {
  const state = states.require(layer);
  state.input = input;
  state.geometry = prepared.geometry;
  state.geometryError = false;
  setAggregateError(state, undefined);
  replaceCompiled(state, prepared.compiled);
  updatePreparationError(layer, false);
  notifyOwningScene(layer);
}

function updatePreparationError(layer: HTMLElement, active: boolean): void {
  reportError(layer, 'mesh-geometry', active && 'Unable to prepare body geometry.');
}

function captureRenderData(layer: HTMLElement): MeshRenderData {
  const state = states.require(layer);
  const appearance = markerLayers.getAppearance(layer);
  return createConstructedMeshRenderData({
    geometry: state.compiled,
    alphaSummary: state.compiled.alphaSummary,
    color: state.tint,
    geometryError:
      state.geometryError || (state.input === 'children' && [...layer.children].some(child => !isPartElement(child))),
    identityInstance: appearance.source === null,
    shading: appearance.shading,
    topologyVersion: state.topologyVersion,
    version: state.version
  });
}

function recompileDeclarative(layer: HTMLElement, state: BodyLayerState): void {
  if (state.input !== 'children' || state.pendingInput === 'geometry') return;
  if (layer.children.length > 64) {
    scheduleBodyPreparation(layer, { input: 'children' });
    return;
  }
  const children = [...layer.children].filter(isPartElement);
  const { geometry, lastValidPart } = runPreparationSync(readDeclarativeParts(children, state));
  try {
    const normalizedShapes = children.every(isShapeElement) && geometry.every(isNormalizedShape) ? geometry : undefined;
    compileBodyInput(layer, state, { input: 'children', geometry, normalizedShapes });
  } catch {
    cancelBodyPreparation(state);
    setAggregateError(state, lastValidPart);
    state.geometryError = true;
    state.geometry = null;
    replaceCompiled(state, EMPTY_COMPILED_BODY);
  }
  notifyOwningScene(layer);
}

function compileBodyInput(
  layer: HTMLElement,
  state: BodyLayerState,
  {
    input,
    geometry,
    normalizedShapes
  }: {
    readonly input: BodyLayerState['input'];
    readonly geometry: SceneBodyGeometry;
    readonly normalizedShapes?: readonly NormalizedBodyShape[];
  }
): 'applied' | 'pending' {
  if (!bodyGeometryWorkIsBounded(geometry)) {
    scheduleBodyPreparation(layer, { input, geometry });
    return 'pending';
  }
  const compiled = normalizedShapes ? compileNormalizedShapes(normalizedShapes) : compileBodyGeometry(geometry);
  cancelBodyPreparation(state);
  publishCompiledGeometry(layer, { geometry, compiled }, input);
  return 'applied';
}

/** Clears diagnostics on parts that left the body since its previous compilation. */
function clearDepartedParts(state: BodyLayerState, parts: ReadonlySet<HTMLElement>): void {
  for (const part of state.parts) {
    if (parts.has(part)) continue;
    if (state.aggregateErrorPart === part) state.aggregateErrorPart = undefined;
    aggregateErrors.delete(part);
    invalidParts.delete(part);
    updatePartError(part);
  }
  state.parts = parts;
}

function setAggregateError(state: BodyLayerState, part: HTMLElement | undefined): void {
  if (state.aggregateErrorPart && state.aggregateErrorPart !== part)
    setPartError(state.aggregateErrorPart, aggregateErrors, false);
  if (part) setPartError(part, aggregateErrors, true);
  state.aggregateErrorPart = part;
}

function replaceCompiled(state: BodyLayerState, compiled: CompiledBodyGeometry): void {
  state.compiled = {
    ...compiled,
    uvs: compiled.uvs ?? null,
    alphaSummary: compiled.alphaSummary ?? summarizeRGBAAlpha(compiled.colors)
  };
  state.topologyVersion += 1;
  state.version += 1;
}

function isNormalizedShape(node: PartGeometry): node is NormalizedBodyShape {
  return node.type !== undefined;
}

function readPart(part: HTMLElement): PartGeometry | null | undefined {
  try {
    if (!isShapeElement(part)) return readMesh(part);
    const shape = normalizeBodyShape(
      {
        ...readPartTransform(part),
        color: readString(part, 'color', '#ffffff'),
        type: readString(part, 'type', 'cube')
      },
      'shape'
    );
    setPartError(part, invalidParts, false);
    return shape;
  } catch {
    setPartError(part, invalidParts, true);
    return null;
  }
}

/** Reads one mesh part; an unloaded, empty, or not yet upgraded mesh contributes no nodes. */
function readMesh(mesh: HTMLElement): SceneBodyMeshNode | undefined {
  const transform = normalizeBodyTransform(readPartTransform(mesh), 'mesh');
  setPartError(mesh, invalidParts, false);
  const geometry = meshLayers.registered(mesh) ? meshLayers.getPartGeometry(mesh) : null;
  if (!geometry) return undefined;
  // Matches standalone meshes, where unsupported CSS colors fall back to white.
  const [r, g, b, a] = parseCSSColor(readString(mesh, 'color', '#ffffff')) ?? DEFAULT_PART_COLOR;
  // The body draws direct mesh parts together, so they share uniforms.
  return { geometry, color: [r, g, b, a * getLocalOpacity(mesh)], ...transform };
}

function readPartTransform(part: HTMLElement) {
  return {
    position: readInput(part, 'position'),
    orientation: readInput(part, 'orientation'),
    scale: readInput(part, 'scale')
  };
}

/** Reads the upgraded property, or the attribute before upgrade; null means unset. */
function readInput(part: HTMLElement, name: string): unknown {
  const property: unknown = Reflect.get(part, name);
  if (property !== undefined) return property;
  const attribute = part.getAttribute(name);
  return attribute === null ? null : JSON.parse(attribute);
}

const invalidParts = new WeakSet<HTMLElement>();
const aggregateErrors = new WeakSet<HTMLElement>();

function setPartError(part: HTMLElement, errors: WeakSet<HTMLElement>, active: boolean): void {
  if (active) errors.add(part);
  else errors.delete(part);
  updatePartError(part);
}

function updatePartError(part: HTMLElement): void {
  const shape = isShapeElement(part);
  reportError(
    part,
    shape ? 'shape-type' : 'mesh-part',
    (invalidParts.has(part) || aggregateErrors.has(part)) &&
      (shape
        ? 'Scene shape type or transform is invalid.'
        : 'Body mesh transform is invalid, or the body exceeds its geometry limits.')
  );
}

function isShapeElement(element: Element): element is HTMLElement {
  return element.localName === SCENE_SHAPE_TAG;
}

function isPartElement(element: Element): element is HTMLElement {
  return isShapeElement(element) || isSceneBodyPart(element);
}

const DEFAULT_PART_COLOR: Readonly<RGBA> = [1, 1, 1, 1];

function readString(element: HTMLElement, name: string, fallback: string): string {
  const value: unknown = Reflect.get(element, name);
  return typeof value === 'string' ? value : (element.getAttribute(name) ?? fallback);
}
