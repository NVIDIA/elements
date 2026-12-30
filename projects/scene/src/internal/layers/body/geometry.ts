// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../../algorithms/chunk-traversal.js';
import { EMPTY_ALPHA_SUMMARY, mergeAlphaSummaries, summarizeRGBAAlpha, type AlphaSummary } from '../../color/alpha.js';
import { resolveSceneColor } from '../../color/color.js';
import { PreparedRGBAModulation } from '../../color/modulation.js';
import type { RGBA } from '../../color/types.js';
import { identityPreciseMat4, multiplyPreciseMat4 } from '../../math/mat4.js';
import { MeshAssembly, type MeshAssemblyPart } from '../../math/mesh-assembly.js';
import type { Matrix4 } from '../../math/types.js';
import {
  yieldPreparation,
  resumePreparation,
  runPreparationSync,
  PREPARATION_CHUNK_SIZE,
  type PreparationContext
} from '../../rendering/preparation.js';
import { MESH_GEOMETRY_ATTRIBUTES, validateMeshGeometrySteps, type MeshGeometryInput } from '../mesh/geometry.js';
import { processMeshCore, processMeshCoreSteps } from '../mesh/processing.js';
import type { SceneMeshGeometry } from '../mesh/types.js';
import { compileShapes, getBodyPrimitiveGeometry, prepareBodyShapes } from './compile.js';
import { MAX_BODY_NODES, MAX_GEOMETRY_BYTES } from './limits.js';
import { bodyTransformMatrix, normalizeBodyTransform } from './transform.js';
import type { SceneBodyGeometry, SceneBodyMeshNode, SceneBodyNode, SceneBodyPrimitiveNode } from './types.js';

const DEFAULT_COLOR: Readonly<RGBA> = [1, 1, 1, 1];

export interface CompiledBodyGeometry extends ReturnType<typeof compileShapes> {
  readonly alphaSummary?: AlphaSummary;
  readonly uvs?: Float32Array;
}

interface Piece {
  readonly geometry: MeshGeometryInput;
  readonly matrix: Matrix4;
  readonly color: RGBA;
}

/** Validates and captures a static graph into the shared mesh renderer representation. */
export function compileBodyGeometry(geometry: SceneBodyGeometry): CompiledBodyGeometry {
  validateBodyGeometry(geometry);
  if (geometry.every(isSimplePrimitive)) return compileShapes(geometry);
  const compiled = runPreparationSync(assemblePieces(geometry, Number.MAX_SAFE_INTEGER));
  if (!compiled) throw new TypeError('Body piece must contain mesh positions.');
  return compiled;
}

/** Bounds synchronous property assignments before traversing or reading their complete payload. */
export function bodyGeometryWorkIsBounded(geometry: SceneBodyGeometry): boolean {
  if (!Array.isArray(geometry)) throw new TypeError('body geometry must be an array.');
  let work = 0;
  let nodes = 0;
  function visit(items: SceneBodyGeometry, depth: number): boolean {
    validateHierarchyLevel(items, depth);
    for (const node of items) {
      if (++nodes > 64) return false;
      if (!isNode(node)) throw new TypeError('body nodes must be objects.');
      validateNode(node);
      if (node.children !== undefined) {
        if (!visit(node.children, depth + 1)) return false;
      } else if (node.geometry !== undefined) {
        work += meshWork(node.geometry);
      } else {
        const primitive = getBodyPrimitiveGeometry(node.type);
        work += primitive.vertices.length * 2 + primitive.indices.length;
      }
      if (work > PREPARATION_CHUNK_SIZE) return false;
    }
    return true;
  }
  return visit(geometry, 0);
}

function meshWork(geometry: SceneMeshGeometry): number {
  let work = compiledByteLength(geometry) / 4;
  for (const name of MESH_GEOMETRY_ATTRIBUTES) {
    const values = geometry[name];
    if (ArrayBuffer.isView(values)) work += values.byteLength / 4;
  }
  return work;
}

/** Validates and assembles borrowed geometry without blocking a browser task on the full payload. */
export async function prepareBodyGeometry(
  geometry: SceneBodyGeometry,
  context: PreparationContext
): Promise<CompiledBodyGeometry | undefined> {
  if (!(await yieldPreparation(context))) return undefined;
  validateBodyGeometry(geometry);
  const primitives = await resumePreparation(simplePrimitives(geometry), context);
  if (primitives === undefined) return undefined;
  if (primitives) return prepareBodyShapes(geometry as readonly SceneBodyPrimitiveNode[], context);
  const compiled = await resumePreparation(assemblePieces(geometry, PREPARATION_CHUNK_SIZE), context);
  return compiled ? resumePreparation(summarizeBodyAlpha(compiled), context) : undefined;
}

function* assemblePieces(
  geometry: SceneBodyGeometry,
  chunkSize: number
): Generator<void, CompiledBodyGeometry | undefined> {
  const pieces = yield* collectPieces(geometry, chunkSize);
  const synchronous = chunkSize === Number.MAX_SAFE_INTEGER;
  const parts: MeshAssemblyPart[] = [];
  for (const piece of pieces) {
    const processed = synchronous ? processMeshCore(piece.geometry) : yield* processMeshCoreSteps(piece.geometry);
    if (!processed) return undefined;
    parts.push(piecePart(piece, processed));
    if (!synchronous && parts.length % 64 === 0) yield;
  }
  return yield* new MeshAssembly(parts, { includeUvs: true }).assembleSteps(BODY_ASSEMBLY_OPTIONS, chunkSize);
}

function* summarizeBodyAlpha(compiled: CompiledBodyGeometry): Generator<void, CompiledBodyGeometry> {
  let alphaSummary = EMPTY_ALPHA_SUMMARY;
  yield* visitChunks(compiled.colors.length, PREPARATION_CHUNK_SIZE, (start, end) => {
    alphaSummary = mergeAlphaSummaries(alphaSummary, summarizeRGBAAlpha(compiled.colors.subarray(start, end)));
  });
  return { ...compiled, alphaSummary };
}

const BODY_ASSEMBLY_OPTIONS = {
  onPositionOverflow: () => {
    throw new RangeError('body positions must fit the finite Float32 range.');
  }
};

function* simplePrimitives(geometry: SceneBodyGeometry): Generator<void, boolean> {
  for (let index = 0; index < geometry.length; index += 1) {
    if (!isSimplePrimitive(geometry[index])) return false;
    if ((index + 1) % 64 === 0) yield;
  }
  return true;
}

function isSimplePrimitive(node: SceneBodyNode | undefined): node is SceneBodyPrimitiveNode {
  if (!isNode(node)) return false;
  validateNode(node);
  return node.type !== undefined;
}

function* collectPieces(roots: SceneBodyGeometry, chunkSize = PREPARATION_CHUNK_SIZE): Generator<void, Piece[]> {
  const pieces: Piece[] = [];
  const ancestors = new Set<SceneBodyNode>();
  let nodeCount = 0;
  let bytes = 0;
  function* visit(nodes: SceneBodyGeometry, parent: Matrix4, depth: number): Generator<void> {
    validateHierarchyLevel(nodes, depth);
    for (const node of nodes) {
      if (!isNode(node)) throw new TypeError('body nodes must be objects.');
      if (++nodeCount > MAX_BODY_NODES || ancestors.has(node))
        throw new RangeError('body hierarchy exceeds its node limit or contains a cycle.');
      validateNode(node);
      const matrix = multiplyPreciseMat4(parent, bodyTransformMatrix(normalizeBodyTransform(node, 'node')));
      if (node.children !== undefined) {
        ancestors.add(node);
        yield* visit(node.children, matrix, depth + 1);
        ancestors.delete(node);
      } else {
        yield* capturePiece(node, matrix);
      }
      if (nodeCount % 64 === 0 && chunkSize !== Number.MAX_SAFE_INTEGER) yield;
    }
  }
  function* capturePiece(node: SceneBodyPrimitiveNode | SceneBodyMeshNode, matrix: Matrix4): Generator<void> {
    const source: SceneMeshGeometry = node.geometry ?? compileShapes([{ type: node.type }]);
    bytes += compiledByteLength(source);
    if (bytes > MAX_GEOMETRY_BYTES) throw new RangeError('body geometry exceeds the compiled allocation limit.');
    const geometry = {
      ...source,
      normals: source.normals ?? null,
      colors: source.colors ?? null,
      indices: source.indices ?? null,
      uvs: source.uvs ?? null
    };
    yield* validateMeshGeometrySteps(geometry, chunkSize);
    pieces.push({ geometry, matrix, color: resolveSceneColor(node.color ?? DEFAULT_COLOR) });
  }
  yield* visit(roots, identityPreciseMat4(), 0);
  return pieces;
}

function validateBodyGeometry(geometry: SceneBodyGeometry): void {
  if (!Array.isArray(geometry)) throw new TypeError('body geometry must be an array.');
  if (geometry.length > MAX_BODY_NODES) throw new RangeError('body geometry exceeds its node limit.');
}

function validateHierarchyLevel(nodes: SceneBodyGeometry, depth: number): void {
  if (!Array.isArray(nodes)) throw new TypeError('body children must be an array.');
  if (depth > 128) throw new RangeError('body hierarchy is too deep.');
}

function validateNode(node: SceneBodyNode): void {
  if (node.name !== undefined && typeof node.name !== 'string') throw new TypeError('body node names must be strings.');
  const inputs = [node.type, node.geometry, node.children].filter(value => value !== undefined);
  if (inputs.length !== 1) throw new TypeError('body nodes must define exactly one of type, geometry, or children.');
}

function isNode(value: unknown): value is SceneBodyNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compiledByteLength(source: SceneMeshGeometry): number {
  if (!(source.positions instanceof Float32Array)) throw new TypeError('body mesh positions must be a Float32Array.');
  const expanded = !source.normals && source.indices;
  const vertices = expanded ? source.indices.length : source.positions.length / 3;
  const indices = expanded ? vertices : (source.indices?.length ?? vertices);
  return vertices * 12 * Float32Array.BYTES_PER_ELEMENT + indices * Uint32Array.BYTES_PER_ELEMENT;
}

function piecePart(piece: Piece, processed: NonNullable<ReturnType<typeof processMeshCore>>): MeshAssemblyPart {
  return {
    positions: { values: processed.positions, offset: 0, stride: 3 },
    normals: { values: processed.normals, offset: 0, stride: 3 },
    colors: { values: processed.colors ?? DEFAULT_COLOR, offset: 0, stride: processed.colors ? 4 : 0 },
    uvs: processed.uvs ? { values: processed.uvs, offset: 0, stride: 2 } : undefined,
    indices: processed.indices,
    vertexCount: processed.vertexCount,
    matrix: piece.matrix,
    modulation: new PreparedRGBAModulation(piece.color)
  };
}
