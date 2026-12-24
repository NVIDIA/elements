// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { visitChunks } from '../../algorithms/chunk-traversal.js';
import { decodeUnorm8 } from '../../color/rgba8.js';
import { writeGridNormal } from '../../math/grid-gradient.js';
import { PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import type { ProcessedMeshGeometry } from '../mesh/processing.js';
import type { HeightfieldMeshData } from '../mesh/render-data.js';
import type { CPUMeshLayerResources, MeshRendererDevice } from '../mesh/renderer-types.js';
import { visitUploadSpans } from './publication.js';
import type { HeightfieldRegion } from './types.js';

/** Update CPU staging arrays only. The GPU keeps the last complete surface until publication. */
export function* refreshHeightfield(
  source: HeightfieldMeshData,
  target: ProcessedMeshGeometry,
  work: HeightfieldRegion
): Generator<void, HeightfieldRegion> {
  const grid = { values: source.heights, columns: source.columns, rows: source.rows, spacing: source.spacing };
  yield* visitChunks(work.width * work.height, PREPARATION_CHUNK_SIZE, (start, end) => {
    for (let sample = start; sample < end; sample += 1) {
      const row = work.row + Math.floor(sample / work.width);
      const column = work.column + (sample % work.width);
      const index = row * source.columns + column;
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- The region fits the validated grid.
      target.positions[index * 3 + 2] = source.heights[index]!;
      writeGridNormal(grid, target.normals, row, column);
      if (source.colors) {
        for (let channel = index * 4; channel < index * 4 + 4; channel += 1) {
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- Each sample has four channels.
          target.uploadColors[channel] = decodeUnorm8(source.colors[channel]!);
        }
      }
    }
  });
  return work;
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
