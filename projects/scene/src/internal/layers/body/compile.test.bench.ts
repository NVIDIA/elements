// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { requiredAt } from '../../../../test/values.js';
import { compileShapes, type BodyShape } from './compile.js';

const options = { iterations: 10, throws: true, time: 750, warmupTime: 200 } satisfies BenchRunOptions;
const kinds = ['cube', 'sphere', 'cylinder', 'cone', 'pyramid'] as const;

describe('body shape compilation', () => {
  for (const kind of ['cube', 'sphere', 'mixed'] as const) {
    for (const count of kind === 'mixed' ? [100] : [1, 100]) {
      const batch = count === 1 ? 64 : 1;
      const shapes = Array.from({ length: count }, (_, index): BodyShape => ({
        type: kind === 'mixed' ? requiredAt(kinds, index % kinds.length) : kind,
        position: [index, index % 3, 0],
        orientation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        scale: [index % 2 ? -1 : 1, 2, 0.5],
        color: [0.25, 0.5, 0.75, 1]
      }));

      test(`compiles ${count} ${kind} shapes, batch ${batch}`, async ({ bench }) => {
        await bench('complete compilation', () => {
          let checksum = 0;
          for (let item = 0; item < batch; item += 1) {
            const compiled = compileShapes(shapes);
            checksum += compiled.positions.length + compiled.indices.length + requiredAt(compiled.normals, 0);
          }
          return checksum;
        }).run(options);
      });
    }
  }
});
