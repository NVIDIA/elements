// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { instanceVertexShader } from './instance-shader.js';

describe(instanceVertexShader.name, () => {
  for (const geometry of ['marker', 'outline', 'mesh', 'compact'] as const) {
    it(`keeps ${geometry} color and pick positions identical`, () => {
      const color = instanceVertexShader(geometry, 'color');
      const pick = instanceVertexShader(geometry, 'pick');
      const marker = geometry === 'compact' ? 'nve_compact_indices[input.instanceIndex]' : 'input.instanceIndex';
      for (const shader of [color, pick]) {
        expect(shader).toContain(`nve_load_marker(${marker})`);
        expect(shader.includes('output.uv = input.uv')).toBe(geometry === 'mesh');
        expect(shader.includes('output.normal = normalize')).toBe(geometry !== 'outline');
      }
      expect(color).not.toContain('output.id =');
      expect(pick).toContain(`output.id = scene.pickId + ${marker};`);
      expect(pick.split('@vertex')[1]?.split('output.id =')[0]?.trim()).toEqual(
        color.split('@vertex')[1]?.split('return output')[0]?.trim()
      );
    });
  }
});
