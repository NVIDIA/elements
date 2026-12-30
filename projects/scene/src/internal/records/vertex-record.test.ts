// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { LineVertexBuffer } from '../layers/lines/buffer.js';
import { PointBuffer } from '../layers/points/buffer.js';
import { TriangleVertexBuffer } from '../layers/triangles/buffer.js';

describe('packed vertex handles', () => {
  it('edits and replaces each layout at its own stride', () => {
    for (const BufferType of [PointBuffer, LineVertexBuffer, TriangleVertexBuffer]) {
      const buffer = new BufferType({ records: [{}, {}] });
      const version = buffer.version;
      const second = buffer.at(1);
      second.position.set(1, 2, 3);
      second.color = [0, 1, 0, 1];
      expect(buffer.version).toBe(version + 2);
      expect(buffer.at(0).position.toArray()).toEqual([0, 0, 0]);
      expect(buffer.at(0).color).toEqual([1, 1, 1, 1]);
      expect(second.position.toArray()).toEqual([1, 2, 3]);
      expect(second.color).toEqual([0, 1, 0, 1]);
      buffer.set(1, { position: [4, 5, 6], color: [1, 0, 0, 1] });
      expect(buffer.version).toBe(version + 3);
      expect(second.position.toArray()).toEqual([4, 5, 6]);
      expect(second.color).toEqual([1, 0, 0, 1]);
      expect(buffer.at(0).position.toArray()).toEqual([0, 0, 0]);
      expect(buffer.at(0).color).toEqual([1, 1, 1, 1]);
    }
  });
});
