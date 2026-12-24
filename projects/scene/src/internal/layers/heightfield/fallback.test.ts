// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { runPreparation, runPreparationSync } from '../../rendering/preparation.js';
import { processMeshGeometry } from '../mesh/processing.js';
import { compileHeightfield } from './compile.js';
import { refreshHeightfield } from './fallback.js';
import { fullRegion, normalRegion } from './publication.js';

describe('heightfield CPU refresh', () => {
  it('matches a fresh compile at the grid edge without rebuilding the topology', () => {
    const grid = {
      columns: 4,
      rows: 3,
      spacing: 2,
      heights: new Float32Array(12),
      colors: new Uint8Array(48),
      origin: [2, 4] as const
    };
    const mesh = processMeshGeometry({ ...compileHeightfield(grid), uvs: null });
    if (!mesh) throw new Error('Missing terrain');
    const indices = mesh.indices;
    grid.heights[3] = 2;
    grid.colors.set([76, 126, 255, 128], 12);
    const work = normalRegion(grid, { column: 3, row: 0, width: 1, height: 1 });
    runPreparationSync(refreshHeightfield(grid, mesh, work));
    const fresh = compileHeightfield(grid);
    expect(mesh.indices).toBe(indices);
    expect(mesh.positions).toEqual(fresh.positions);
    expect(mesh.normals).toEqual(fresh.normals);
    expect(mesh.uploadColors).toEqual(fresh.colors);
  });

  it('discards interrupted work and recovers the complete surface on the next refresh', async () => {
    const grid = { columns: 131, rows: 131, spacing: 1, heights: new Float32Array(131 * 131), origin: [0, 0] as const };
    const mesh = processMeshGeometry({ ...compileHeightfield(grid), uvs: null });
    if (!mesh) throw new Error('Missing terrain');
    const source = { ...grid, colors: null };
    const work = fullRegion(grid);
    grid.heights.fill(3);
    let yields = 0;
    const result = await runPreparation(refreshHeightfield(source, mesh, work), {
      isCurrent: () => yields < 2,
      yield: async () => {
        yields += 1;
      }
    });
    expect(result).toBeUndefined();
    expect(mesh.positions[2]).toBe(3);
    expect(mesh.positions.at(-1)).toBe(0);
    grid.heights.fill(9);
    runPreparationSync(refreshHeightfield(source, mesh, work));
    expect(mesh.positions[2]).toBe(9);
    expect(mesh.positions.at(-1)).toBe(9);
  });
});
