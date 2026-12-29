// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { MARKER } from '../../records/layouts/built-ins.js';
import { writeMarker } from '../../records/layouts/codecs.js';
import { PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import { mergeVersionedRangeSnapshots, type VersionedRangeSnapshot } from '../../structures/versioned-range-journal.js';
import type { HeightfieldGrid } from '../heightfield/types.js';
import { MESH_GEOMETRY_ATTRIBUTES, type MeshGeometryInput } from './geometry.js';
import type { ProcessedMeshGeometry } from './processing.js';
import type { HeightfieldMeshData, MeshGeometryAttribute, MeshRenderData } from './render-data.js';
import type { MeshGeometryUpload } from './resources.js';

export interface MeshGeometrySource extends MeshGeometryInput {
  readonly topologyVersion: number;
  readonly versions: MeshRenderData['geometryVersions'];
}

export function meshSource(item: MeshRenderItem, geometry: MeshGeometryInput = item.data): MeshGeometrySource {
  return {
    colors: geometry.colors,
    indices: geometry.indices,
    normals: geometry.normals,
    positions: geometry.positions,
    topologyVersion: item.data.topologyVersion,
    uvs: geometry.uvs,
    versions: { ...item.data.geometryVersions }
  };
}

export function sameMeshGeometrySource(source: MeshGeometrySource, item: MeshRenderItem): boolean {
  return sameGeometryVersion(source, item.data, item.data.geometryVersions);
}

export function sameMeshSources(left: MeshGeometrySource, right: MeshGeometrySource): boolean {
  return sameGeometryVersion(left, right, right.versions);
}

function sameGeometryVersion(
  left: MeshGeometrySource,
  right: MeshGeometryInput & { readonly topologyVersion: number },
  versions: MeshRenderData['geometryVersions']
): boolean {
  return (
    left.topologyVersion === right.topologyVersion &&
    left.positions === right.positions &&
    left.normals === right.normals &&
    left.uvs === right.uvs &&
    left.colors === right.colors &&
    left.indices === right.indices &&
    MESH_GEOMETRY_ATTRIBUTES.every(attribute => left.versions[attribute] === versions[attribute])
  );
}

export function requiresMeshPreparation(data: MeshRenderData): boolean {
  return meshPreparationWork(data) > PREPARATION_CHUNK_SIZE;
}

function meshPreparationWork(data: MeshRenderData): number {
  const vertexCount = (data.positions?.length ?? 0) / 3;
  const defaultColorWork = data.colors === null ? vertexCount * 4 : 0;
  if (data.normals !== null) return vertexCount + defaultColorWork;
  const indexCount = data.indices?.length;
  const generatedVertexCount = indexCount ?? vertexCount;
  const attributeWidth = (data.uvs === null ? 0 : 2) + (data.colors === null ? 0 : 4);
  return vertexCount + defaultColorWork + generatedVertexCount * 4 + (indexCount ?? 0) * attributeWidth;
}

export function heightfieldTopologyWorkIsBounded(source: HeightfieldMeshData): boolean {
  return (source.rows - 1) * (source.columns - 1) <= PREPARATION_CHUNK_SIZE;
}

export function heightfieldPreparationWorkIsBounded(source: HeightfieldMeshData): boolean {
  return source.rows * source.columns <= PREPARATION_CHUNK_SIZE && heightfieldTopologyWorkIsBounded(source);
}

export function heightfieldGrid(source: HeightfieldMeshData): HeightfieldGrid {
  return {
    columns: source.columns,
    heights: source.heights,
    origin: source.origin,
    rows: source.rows,
    spacing: source.spacing,
    ...(source.colors ? { colors: source.colors } : {})
  };
}

export function retainGeometryUploadRanges(item: MeshRenderItem, previous?: MeshRenderItem): MeshRenderItem {
  if (!previous || previous.data.topologyVersion !== item.data.topologyVersion) return item;
  const ranges: MeshRenderData['geometryUploadRanges'][number][] = [];
  const geometryUploadBaseVersions: Partial<Record<MeshGeometryAttribute, number>> = {};
  for (const attribute of MESH_GEOMETRY_ATTRIBUTES) {
    const history = mergeVersionedRangeSnapshots(
      attributeHistory(previous.data, attribute),
      attributeHistory(item.data, attribute),
      item.data.geometryVersions[attribute]
    );
    if (!history) continue;
    geometryUploadBaseVersions[attribute] = history.baseVersion;
    for (const range of history.ranges) ranges.push({ ...range, attribute });
  }
  return { ...item, data: { ...item.data, geometryUploadRanges: ranges, geometryUploadBaseVersions } };
}

function attributeHistory(data: MeshRenderData, attribute: MeshGeometryAttribute): VersionedRangeSnapshot | undefined {
  const baseVersion = data.geometryUploadBaseVersions?.[attribute];
  if (baseVersion === undefined) return undefined;
  return {
    baseVersion,
    version: data.geometryVersions[attribute],
    ranges: data.geometryUploadRanges.filter(range => range.attribute === attribute)
  };
}

export function meshUpload(processed: ProcessedMeshGeometry): MeshGeometryUpload {
  return {
    colors: processed.uploadColors,
    indices: processed.indices,
    normals: processed.normals,
    positions: processed.positions,
    uvs: processed.uploadUvs
  };
}

export function createIdentityMarkerBytes(): Uint8Array {
  const bytes = new Uint8Array(MARKER.stride);
  writeMarker(bytes, 0, { position: [0, 0, 0] });
  return bytes;
}
