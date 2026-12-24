// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { AlphaSummary } from '../../color/alpha.js';
import type { RGBA } from '../../color/types.js';
import type { SceneShading } from '../../rendering/lighting.js';
import type { RangeInterval } from '../../structures/range-set.js';
import type { HeightfieldChange } from '../heightfield/publication.js';

export type MeshGeometryAttribute = 'positions' | 'normals' | 'uvs' | 'colors' | 'indices';

export interface MeshGeometryUploadRange extends Readonly<RangeInterval> {
  readonly attribute: MeshGeometryAttribute;
}

type MeshGeometryAttributeVersions = Readonly<Record<MeshGeometryAttribute, number>>;

export interface HeightfieldMeshData {
  readonly sampleVersion?: number;
  readonly change?: HeightfieldChange;
  readonly colors: Uint8Array | null;
  readonly columns: number;
  readonly heights: Float32Array;
  readonly origin: readonly [number, number];
  readonly rows: number;
  readonly spacing: number;
}

export interface MeshRenderData {
  readonly bytes: Uint8Array | null;
  readonly uploadRanges: readonly Readonly<RangeInterval>[];
  readonly transparent: boolean;
  readonly ready: boolean;
  readonly positions: Float32Array | null;
  readonly normals: Float32Array | null;
  readonly uvs: Float32Array | null;
  readonly colors: Float32Array | null;
  readonly indices: Uint32Array | null;
  readonly texture: ImageBitmap | null;
  readonly color: RGBA;
  readonly version: number;
  readonly topologyVersion: number;
  readonly geometryError: boolean;
  readonly geometryUploadRanges: readonly MeshGeometryUploadRange[];
  /** Earliest attribute versions covered by these source ranges. Missing entries require a full refresh. */
  readonly geometryUploadBaseVersions?: Partial<MeshGeometryAttributeVersions>;
  readonly geometryVersions: MeshGeometryAttributeVersions;
  readonly identityInstance: boolean;
  readonly heightfield?: HeightfieldMeshData;
  readonly shading?: SceneShading;
}

/** Renderer-boundary input shared by authored meshes and geometry constructors. */
interface ConstructedMeshRenderDataOptions {
  /** Alpha counts captured with vertex or heightfield colors. */
  readonly alphaSummary: AlphaSummary;
  readonly color: RGBA;
  readonly colors: Float32Array | null;
  readonly geometryError: boolean;
  readonly geometryUploadRanges?: readonly MeshGeometryUploadRange[];
  readonly geometryUploadBaseVersions?: Partial<MeshGeometryAttributeVersions>;
  readonly geometryVersions?: MeshGeometryAttributeVersions;
  readonly identityInstance: boolean;
  readonly heightfield?: HeightfieldMeshData;
  readonly indices: Uint32Array | null;
  readonly normals: Float32Array | null;
  readonly positions: Float32Array | null;
  readonly texture: ImageBitmap | null;
  readonly topologyVersion: number;
  readonly uvs: Float32Array | null;
  readonly version: number;
  readonly shading?: SceneShading;
}

/** Produces one normalized renderer snapshot for mesh-like geometry. */
export function createConstructedMeshRenderData(options: ConstructedMeshRenderDataOptions): MeshRenderData {
  const texture = options.uvs ? options.texture : null;
  const ready = !options.geometryError && (!!options.positions?.length || options.heightfield !== undefined);
  return {
    bytes: null,
    uploadRanges: [],
    transparent: meshIsTransparent(options, texture),
    ready,
    positions: options.positions,
    normals: options.normals,
    uvs: options.uvs,
    colors: options.colors,
    indices: options.indices,
    texture,
    color: [...options.color] as RGBA,
    version: options.version,
    topologyVersion: options.topologyVersion,
    geometryError: options.geometryError,
    geometryUploadRanges: options.geometryUploadRanges ?? [],
    geometryUploadBaseVersions: options.geometryUploadBaseVersions,
    geometryVersions: options.geometryVersions ?? createMeshGeometryAttributeVersions(),
    identityInstance: ready && options.identityInstance,
    ...(options.heightfield ? { heightfield: options.heightfield } : {}),
    shading: options.shading ?? 'lit'
  };
}

export function createMeshGeometryAttributeVersions(): Record<MeshGeometryAttribute, number> {
  return { colors: 0, indices: 0, normals: 0, positions: 0, uvs: 0 };
}

function meshIsTransparent(options: ConstructedMeshRenderDataOptions, texture: ImageBitmap | null): boolean {
  if (texture !== null || options.color[3] < 1) return true;
  return options.alphaSummary.zero + options.alphaSummary.partial > 0;
}
