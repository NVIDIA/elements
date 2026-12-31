// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { EMPTY_ALPHA_SUMMARY, type AlphaSummary } from '../../color/alpha.js';
import type { RGBA } from '../../color/types.js';
import type { SceneShading } from '../../rendering/lighting.js';
import type { RangeInterval } from '../../structures/range-set.js';
import { hasVersionedRangeCoverage, type VersionedRangeSnapshot } from '../../structures/versioned-range-journal.js';
import type { HeightfieldChange } from '../heightfield/publication.js';
import type { HeightfieldGridSnapshot } from '../heightfield/types.js';
import { EMPTY_MESH_GEOMETRY, type MeshGeometryInput } from './geometry.js';

export type MeshGeometryAttribute = keyof MeshGeometryInput;

export interface MeshGeometryUploadRange extends Readonly<RangeInterval> {
  readonly attribute: MeshGeometryAttribute;
}

type MeshGeometryAttributeVersions = Readonly<Record<MeshGeometryAttribute, number>>;
type MeshGeometryUploads = Partial<Record<MeshGeometryAttribute, VersionedRangeSnapshot>>;

export interface HeightfieldMeshData extends HeightfieldGridSnapshot {
  readonly sampleVersion?: number;
  readonly change?: HeightfieldChange;
}

export interface MeshRenderData extends MeshGeometryInput {
  readonly transparent: boolean;
  readonly ready: boolean;
  readonly texture: ImageBitmap | null;
  readonly color: RGBA;
  readonly topologyVersion: number;
  readonly geometryError: boolean;
  /** Missing upload histories require a full refresh of the affected attribute. */
  readonly geometryUploads: Readonly<MeshGeometryUploads>;
  readonly geometryVersions: MeshGeometryAttributeVersions;
  readonly identityInstance: boolean;
  readonly heightfield?: HeightfieldMeshData;
  readonly shading?: SceneShading;
}

/** Renderer-boundary input shared by authored meshes and geometry constructors. */
type ConstructedMeshRenderDataOptions = Pick<
  MeshRenderData,
  'color' | 'topologyVersion' | 'geometryError' | 'identityInstance' | 'heightfield' | 'shading'
> &
  Partial<Pick<MeshRenderData, 'geometryUploads' | 'geometryVersions' | 'texture'>> & {
    readonly geometry?: MeshGeometryInput;
    readonly alphaSummary?: AlphaSummary;
  };

const EMPTY_GEOMETRY_UPLOADS = Object.freeze({});

/** Produces one normalized renderer snapshot for mesh-like geometry. */
export function createConstructedMeshRenderData(options: ConstructedMeshRenderDataOptions): MeshRenderData {
  const geometry = options.geometry ?? EMPTY_MESH_GEOMETRY;
  const texture = geometry.uvs ? (options.texture ?? null) : null;
  const ready = meshIsReady(options, geometry);
  return {
    transparent: meshIsTransparent(options, texture),
    ready,
    positions: geometry.positions,
    normals: geometry.normals,
    uvs: geometry.uvs,
    colors: geometry.colors,
    indices: geometry.indices,
    texture,
    color: [...options.color],
    topologyVersion: options.topologyVersion,
    geometryError: options.geometryError,
    geometryUploads: options.geometryUploads ?? EMPTY_GEOMETRY_UPLOADS,
    geometryVersions: options.geometryVersions ?? createMeshGeometryAttributeVersions(),
    identityInstance: ready && options.identityInstance,
    ...(options.heightfield ? { heightfield: options.heightfield } : {}),
    shading: options.shading ?? 'lit'
  };
}

export function createMeshGeometryAttributeVersions(): Record<MeshGeometryAttribute, number> {
  return { colors: 0, indices: 0, normals: 0, positions: 0, uvs: 0 };
}

export function coveredMeshUploadRanges(
  history: VersionedRangeSnapshot | undefined,
  previousVersion: number | undefined
): readonly RangeInterval[] | undefined {
  if (history && hasVersionedRangeCoverage(history.baseVersion, history.version, previousVersion))
    return history.ranges;
  return undefined;
}

function meshIsReady(options: ConstructedMeshRenderDataOptions, geometry: MeshGeometryInput): boolean {
  return !options.geometryError && (!!geometry.positions?.length || options.heightfield !== undefined);
}

function meshIsTransparent(options: ConstructedMeshRenderDataOptions, texture: ImageBitmap | null): boolean {
  if (texture !== null || options.color[3] < 1) return true;
  const { zero, partial } = options.alphaSummary ?? EMPTY_ALPHA_SUMMARY;
  return zero + partial > 0;
}
