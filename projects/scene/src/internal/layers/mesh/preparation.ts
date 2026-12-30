// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { MARKER } from '../../records/layouts/built-ins.js';
import { writeMarker } from '../../records/layouts/codecs.js';
import { PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import { mergeVersionedRangeSnapshots, type VersionedRangeSnapshot } from '../../structures/versioned-range-journal.js';
import { MESH_GEOMETRY_ATTRIBUTES, type MeshGeometryInput } from './geometry.js';
import type { ProcessedMeshGeometry } from './processing.js';
import type { MeshGeometryAttribute, MeshRenderData } from './render-data.js';
import type { MeshGeometryUpload } from './resources.js';

export interface MeshGeometrySource extends MeshGeometryInput {
  readonly topologyVersion: number;
  readonly geometryVersions: MeshRenderData['geometryVersions'];
}

export function meshSource(item: MeshRenderItem, geometry: MeshGeometryInput = item.data): MeshGeometrySource {
  return {
    colors: geometry.colors,
    indices: geometry.indices,
    normals: geometry.normals,
    positions: geometry.positions,
    topologyVersion: item.data.topologyVersion,
    uvs: geometry.uvs,
    geometryVersions: { ...item.data.geometryVersions }
  };
}

export function sameMeshSources(left: MeshGeometrySource, right: MeshGeometrySource): boolean {
  return (
    left.topologyVersion === right.topologyVersion &&
    MESH_GEOMETRY_ATTRIBUTES.every(
      attribute =>
        left[attribute] === right[attribute] && left.geometryVersions[attribute] === right.geometryVersions[attribute]
    )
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
    for (const { offset, size } of history.ranges) ranges.push({ offset, size, attribute });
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
