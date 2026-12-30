// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../../algorithms/chunk-traversal.js';
import { writeGridNormal } from '../../math/grid-gradient.js';
import { PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import { readInBounds } from '../../structures/dense-array.js';
import type { ProcessedMeshGeometry } from '../mesh/processing.js';
import type { HeightfieldMeshData } from '../mesh/render-data.js';
import type { CPUMeshLayerResources, MeshRendererDevice } from '../mesh/renderer.js';
import { heightfieldSamples, writeHeightfieldColors } from './compile.js';
import { visitUploadSpans } from './publication.js';
import { visitGridRows, type GridRowWriter } from './topology.js';
import type { HeightfieldRegion } from './types.js';

/** Update CPU staging arrays only. The GPU keeps the last complete surface until publication. */
export function* refreshHeightfield(
  source: HeightfieldMeshData,
  target: ProcessedMeshGeometry,
  work: HeightfieldRegion
): Generator<void, HeightfieldRegion> {
  const write = refreshRow(source, target, work);
  yield* visitChunks(work.width * work.height, PREPARATION_CHUNK_SIZE, (start, end) =>
    visitGridRows(work.width, { start, end }, write)
  );
  return work;
}

function refreshRow(
  source: HeightfieldMeshData,
  target: ProcessedMeshGeometry,
  region: HeightfieldRegion
): GridRowWriter {
  const samples = heightfieldSamples(source);
  return (row, first, end) => {
    const gridRow = region.row + row;
    const start = gridRow * samples.columns + region.column + first;
    let index = start;
    for (let column = region.column + first; column < region.column + end; column += 1) {
      target.positions[index * 3 + 2] = readInBounds(samples.values, index);
      writeGridNormal(samples, target.normals, gridRow, column);
      index += 1;
    }
    if (source.colors) writeHeightfieldColors(source.colors, target.uploadColors, { start: start * 4, end: index * 4 });
  };
}

export interface HeightfieldRefresh {
  readonly resources: CPUMeshLayerResources;
  readonly source: HeightfieldMeshData;
  readonly work: HeightfieldRegion;
}

export function uploadHeightfieldRefresh(device: MeshRendererDevice, update: HeightfieldRefresh): void {
  const { resources, source, work } = update;
  const { geometry, processed } = resources;
  visitUploadSpans(source.columns, work, (start, end) => {
    device.queue.writeBuffer(geometry.positions, start * 12, processed.positions.subarray(start * 3, end * 3));
    device.queue.writeBuffer(geometry.normals, start * 12, processed.normals.subarray(start * 3, end * 3));
    if (source.colors) {
      device.queue.writeBuffer(geometry.colors, start * 16, processed.uploadColors.subarray(start * 4, end * 4));
    }
  });
  resources.heightfieldSource = source;
}
