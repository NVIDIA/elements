// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { createMeshItem } from '../../../../test/rendering.js';
import { retainGeometryUploadRanges } from './preparation.js';

const options = { iterations: 10, throws: true, time: 750, warmupTime: 200 } satisfies BenchRunOptions;

describe('mesh preparation range history', () => {
  for (const count of [0, 1, 64, 1_024]) {
    const batch = count <= 1 ? 4_096 : count === 64 ? 128 : 8;
    for (const mode of ['continuous', 'missing generation', 'unchanged'] as const) {
      test(`retains ${mode} history with ${count} ranges per attribute, batch ${batch}`, async ({ bench }) => {
        const item = createMeshItem();
        const positions = new Float32Array(Math.max(9, count * 9));
        const colors = new Float32Array(Math.max(12, count * 12));
        const previous = {
          ...item,
          data: {
            ...item.data,
            positions,
            colors,
            geometryVersions: { ...item.data.geometryVersions, positions: 1, colors: 1 },
            geometryUploads: {
              positions: { baseVersion: 0, version: 1, ranges: ranges(count, 0, 12) },
              colors: { baseVersion: 0, version: 1, ranges: ranges(count, 0, 16) }
            }
          }
        };
        const positionVersion = mode === 'unchanged' ? 1 : mode === 'continuous' ? 2 : 4;
        const current = {
          ...previous,
          data: {
            ...previous.data,
            geometryVersions: {
              ...previous.data.geometryVersions,
              positions: positionVersion,
              colors: 2
            },
            geometryUploads: {
              positions:
                mode === 'unchanged'
                  ? undefined
                  : { baseVersion: positionVersion - 1, version: positionVersion, ranges: ranges(count, 1, 12) },
              colors: { baseVersion: 1, version: 2, ranges: ranges(count, 1, 16) }
            }
          }
        };
        await bench('combines pending publication windows', () => {
          let checksum = 0;
          for (let index = 0; index < batch; index += 1) {
            const { positions: positionHistory, colors: colorHistory } = retainGeometryUploadRanges(current, previous)
              .data.geometryUploads;
            checksum +=
              (positionHistory?.ranges.length ?? 0) +
              (colorHistory?.ranges.length ?? 0) +
              (positionHistory?.baseVersion ?? 0);
          }
          return checksum;
        }).run(options);
      });
    }
  }
});

function ranges(count: number, vertexOffset: number, stride: number) {
  return Array.from({ length: count }, (_, index) => ({ offset: (index * 3 + vertexOffset) * stride, size: stride }));
}
