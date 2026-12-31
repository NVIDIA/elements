// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { meshUploadRanges } from '../../../../test/rendering.js';
import { EMPTY_ALPHA_SUMMARY } from '../../color/alpha.js';
import type { MeshRenderItem } from '../../rendering/render-items.js';
import { EMPTY_MESH_GEOMETRY } from './geometry.js';
import { retainGeometryUploadRanges } from './preparation.js';
import {
  createConstructedMeshRenderData,
  createMeshGeometryAttributeVersions,
  type MeshGeometryUploadRange
} from './render-data.js';

describe(retainGeometryUploadRanges.name, () => {
  it('retains the oldest base only across continuous attribute generations', () => {
    const item = createItem([{ attribute: 'positions', offset: 0, size: 12 }]);
    const previous = {
      ...item,
      data: {
        ...item.data,
        geometryVersions: { ...item.data.geometryVersions, positions: 11 },
        geometryUploads: { positions: { baseVersion: 10, version: 11, ranges: [{ offset: 0, size: 12 }] } }
      }
    };
    const contiguous = {
      ...item,
      data: {
        ...item.data,
        geometryVersions: { ...item.data.geometryVersions, positions: 12 },
        geometryUploads: { positions: { baseVersion: 11, version: 12, ranges: [{ offset: 0, size: 12 }] } }
      }
    };
    expect(retainGeometryUploadRanges(contiguous, previous).data.geometryUploads.positions?.baseVersion).toBe(10);
    const gap = {
      ...contiguous,
      data: {
        ...contiguous.data,
        geometryVersions: { ...contiguous.data.geometryVersions, positions: 14 },
        geometryUploads: { positions: { baseVersion: 13, version: 14, ranges: [{ offset: 0, size: 12 }] } }
      }
    };
    expect(retainGeometryUploadRanges(gap, previous).data.geometryUploads.positions?.baseVersion).toBe(13);
    const unchanged = {
      ...previous,
      data: { ...previous.data, geometryUploads: {} }
    };
    expect(retainGeometryUploadRanges(unchanged, previous).data.geometryUploads.positions?.baseVersion).toBe(10);
  });

  it('unions matching generations by attribute without changing either input snapshot', () => {
    const previous = createItem([
      { attribute: 'positions', offset: 0, size: 12 },
      { attribute: 'normals', offset: 0, size: 12 }
    ]);
    const current = {
      ...previous,
      data: {
        ...previous.data,
        geometryVersions: { ...previous.data.geometryVersions, positions: 2, colors: 1 },
        geometryUploads: {
          positions: {
            baseVersion: 1,
            version: 2,
            ranges: [
              { offset: 12, size: 12 },
              { offset: 48, size: 12 }
            ]
          },
          colors: { baseVersion: 0, version: 1, ranges: [{ offset: 0, size: 16 }] }
        }
      }
    };
    const retained = retainGeometryUploadRanges(current, previous);
    expect(meshUploadRanges(retained.data)).toEqual([
      { attribute: 'positions', offset: 0, size: 24 },
      { attribute: 'positions', offset: 48, size: 12 },
      { attribute: 'normals', offset: 0, size: 12 },
      { attribute: 'colors', offset: 0, size: 16 }
    ]);
    expect(meshUploadRanges(previous.data)).toEqual([
      { attribute: 'positions', offset: 0, size: 12 },
      { attribute: 'normals', offset: 0, size: 12 }
    ]);
    expect(meshUploadRanges(current.data)).toHaveLength(3);
    expect(retained.data.positions).toBe(current.data.positions);
  });

  it('discards previous ranges when topology changes', () => {
    const previous = createItem([{ attribute: 'positions', offset: 0, size: 12 }]);
    const current = { ...previous, data: { ...previous.data, topologyVersion: 4, geometryUploads: {} } };
    expect(retainGeometryUploadRanges(current, previous)).toBe(current);
    expect(current.data.geometryUploads).toEqual({});
  });

  it('drops obsolete ranges after a gap and retains unchanged attributes when current history is missing', () => {
    const previous = createItem([
      { attribute: 'positions', offset: 0, size: 12 },
      { attribute: 'colors', offset: 0, size: 16 }
    ]);
    const current = {
      ...previous,
      data: {
        ...previous.data,
        geometryVersions: { ...previous.data.geometryVersions, positions: 4 },
        geometryUploads: { positions: { baseVersion: 3, version: 4, ranges: [{ offset: 24, size: 12 }] } }
      }
    };
    expect(meshUploadRanges(retainGeometryUploadRanges(current, previous).data)).toEqual([
      { attribute: 'positions', offset: 24, size: 12 },
      { attribute: 'colors', offset: 0, size: 16 }
    ]);
    const missing = { ...current, data: { ...current.data, geometryUploads: {} } };
    const result = retainGeometryUploadRanges(missing, previous).data;
    expect(result.geometryUploads).toEqual({
      colors: { baseVersion: 0, version: 1, ranges: [{ offset: 0, size: 16 }] }
    });
  });

  it('returns the current item when there is no previous preparation', () => {
    const current = createItem([{ attribute: 'positions', offset: 0, size: 12 }]);
    expect(retainGeometryUploadRanges(current)).toBe(current);
  });
});

function createItem(geometryUploadRanges: readonly MeshGeometryUploadRange[]): MeshRenderItem {
  const geometryVersions = createMeshGeometryAttributeVersions();
  const geometryUploads: Partial<
    Record<
      keyof typeof geometryVersions,
      { baseVersion: number; version: number; ranges: { offset: number; size: number }[] }
    >
  > = {};
  for (const { attribute, offset, size } of geometryUploadRanges) {
    geometryVersions[attribute] = 1;
    const history = (geometryUploads[attribute] ??= { baseVersion: 0, version: 1, ranges: [] });
    history.ranges.push({ offset, size });
  }
  return {
    data: createConstructedMeshRenderData({
      alphaSummary: EMPTY_ALPHA_SUMMARY,
      color: [1, 1, 1, 1],
      geometry: { ...EMPTY_MESH_GEOMETRY, positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) },
      geometryError: false,
      geometryUploads,
      geometryVersions,
      identityInstance: true,
      texture: null,
      topologyVersion: 3
    }),
    frameMatrix: new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    instances: undefined,
    interactive: false,
    layer: document.createElement('div'),
    type: 'mesh'
  };
}
