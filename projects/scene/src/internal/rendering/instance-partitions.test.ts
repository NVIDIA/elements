// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { required } from '@internals/testing';
import { createGpu, createLineItem, createMarkerItem, createMeshItem } from '../../../test/rendering.js';
import { requiredAt } from '../../../test/values.js';
import type { StoragePartition } from '../gpu/partition.js';
import { LINE_VERTEX } from '../records/layouts/built-ins.js';
import {
  getInstanceAllocation,
  type ConnectedLineDrawPartition,
  getPartitionPickId,
  writeInstancePartitionUniforms
} from './instance-partitions.js';
import { itemRequiresGeometry } from './render-items.js';

describe('instance partition planning', () => {
  it.each([2, 4, 6, 64])(
    'keeps %i independent segment records and identities intact across varied capacities',
    count => {
      const gpu = createGpu();
      for (let capacity = 2; capacity <= 12; capacity += 1) {
        const item = createLineItem(count, 'segments');
        const device = {
          ...gpu.device,
          limits: { maxStorageBufferBindingSize: capacity * LINE_VERTEX.stride, maxBufferSize: 4096 }
        };
        const allocation = getInstanceAllocation(item, device);
        const edges: number[][] = [];
        for (const [index, partition] of required(allocation.partitions, 'Expected partitions.').entries()) {
          const draw = requiredAt(required(allocation.linePartitions, 'Expected line partitions.'), index);
          expect(partition.recordCount % 2).toBe(0);
          expect(partition.recordCount).toBeLessThanOrEqual(capacity);
          expect(draw.joinCount).toBe(0);
          expect(draw.segmentStart).toBe(0);
          for (let local = 0; local < draw.segmentCount; local += 1) {
            const identity = draw.segmentBase + local;
            const first = partition.firstRecord + local * 2;
            expect(first).toBe(identity * 2);
            edges.push([first, first + 1]);
          }
        }
        expect(edges).toEqual(Array.from({ length: count / 2 }, (_, index) => [index * 2, index * 2 + 1]));
      }
    }
  );

  it.each(['strip', 'loop'] as const)(
    'preserves %s segment identities and join neighbors across varied capacities',
    topology => {
      const gpu = createGpu();
      for (let count = 3; count <= 32; count += 1) {
        const item = createLineItem(count, topology);
        for (let capacity = 3; capacity <= 12; capacity += 1) {
          const device = {
            ...gpu.device,
            limits: { maxStorageBufferBindingSize: capacity * LINE_VERTEX.stride, maxBufferSize: 4096 }
          };
          const allocation = getInstanceAllocation(item, device);
          const segments: number[] = [],
            joins: number[] = [];
          for (const [index, partition] of required(allocation.partitions, 'Expected partitions.').entries()) {
            const draw = requiredAt(required(allocation.linePartitions, 'Expected line partitions.'), index);
            const result = inspectConnectedPartition({ partition, draw, count, topology, capacity });
            segments.push(...result.segments);
            joins.push(...result.joins);
          }
          expect(segments).toEqual(
            Array.from({ length: topology === 'loop' ? count : count - 1 }, (_, index) => index)
          );
          expect(joins).toEqual(
            Array.from(
              { length: topology === 'loop' ? count : count - 2 },
              (_, index) => index + (topology === 'strip' ? 1 : 0)
            )
          );
        }
      }
    }
  );

  it.each(['strip', 'loop'] as const)('retains the complete %s allocation when one buffer fits', topology => {
    const item = createLineItem(3, topology);
    const allocation = getInstanceAllocation(item, createGpu().device);
    expect(allocation.key).toBe(`line/${topology}/3/single`);
    expect(allocation.primitiveRecordCount).toBe(3);
    expect(allocation.partitions).toEqual([
      { byteLength: LINE_VERTEX.stride * 3, byteOffset: 0, firstRecord: 0, recordCount: 3 }
    ]);
    expect(allocation.linePartitions).toEqual([
      {
        joinCount: topology === 'loop' ? 3 : 1,
        joinStart: 0,
        segmentBase: 0,
        segmentCount: topology === 'loop' ? 3 : 2,
        segmentStart: 0,
        sourceCount: 3
      }
    ]);
  });

  it.each(['strip', 'loop'] as const)(
    'covers every %s segment and join exactly once across storage partitions',
    topology => {
      const item = createLineItem(10, topology);
      const gpu = createGpu();
      const device = {
        ...gpu.device,
        limits: { maxStorageBufferBindingSize: LINE_VERTEX.stride * 4, maxBufferSize: 4096 }
      };
      const allocation = getInstanceAllocation(item, device);
      const draws = required(allocation.linePartitions, 'Expected line partitions.');
      expect(draws.reduce((count, draw) => count + draw.segmentCount, 0)).toBe(topology === 'loop' ? 10 : 9);
      expect(draws.reduce((count, draw) => count + draw.joinCount, 0)).toBe(topology === 'loop' ? 10 : 8);
      for (const partition of required(allocation.partitions, 'Expected partitions.'))
        expect(partition.byteLength).toBeLessThanOrEqual(160);
      const uniforms = new Float32Array(48);
      writeInstancePartitionUniforms(uniforms, { item, line: draws[0], recordCount: 4 });
      expect(uniforms[36]).toBe(4);
      expect(uniforms[39]).toBe(10);
      expect(getPartitionPickId(item, 4, 100)).toBe(100);
    }
  );

  for (const topology of ['strip', 'loop'] as const) {
    it(`fills nonfinal ${topology} windows and splits only wrapped transfers, including offsets beyond 32 bits`, () => {
      const gpu = createGpu();
      for (const [count, capacity] of [
        [10, 4],
        [41, 5],
        [2 ** 32 + 7, 2 ** 30]
      ] as const) {
        const item = createLineItem(3, topology);
        const limit = capacity * LINE_VERTEX.stride;
        const device = { ...gpu.device, limits: { maxStorageBufferBindingSize: limit, maxBufferSize: limit } };
        const plan = getInstanceAllocation({ ...item, data: { ...item.data, count, capacity: count } }, device);
        const partitions = required(plan.partitions, 'Expected partitions.');
        let next = 0;
        for (const [index, partition] of partitions.entries()) {
          const draw = requiredAt(required(plan.linePartitions, 'Expected line draws.'), index);
          expect(draw.segmentBase).toBe(next);
          next += draw.segmentCount;
          if (index < partitions.length - 1) expect(partition.recordCount).toBe(capacity);
          const ranges = required(partition.sourceRanges, 'Expected window transfers.');
          const wraps = topology === 'loop' && (index === 0 || index === partitions.length - 1);
          expect(ranges).toHaveLength(wraps ? 2 : 1);
          expect(ranges.reduce((total, range) => total + range.size, 0)).toBe(partition.byteLength);
          for (const range of ranges)
            expect(range.sourceOffset + range.size).toBeLessThanOrEqual(count * LINE_VERTEX.stride);
        }
        expect(next).toBe(topology === 'loop' ? count : count - 1);
      }
    });
  }

  it('rejects insufficient connected-line capacity and excludes empty geometry', () => {
    const gpu = createGpu();
    const device = { ...gpu.device, limits: { maxStorageBufferBindingSize: 80, maxBufferSize: 4096 } };
    expect(() => getInstanceAllocation(createLineItem(10), device)).toThrow(RangeError);
    expect(() => getInstanceAllocation(createMeshItem(), gpu.device)).toThrow(TypeError);
    expect(itemRequiresGeometry(createMarkerItem(0))).toBe(false);
    expect(itemRequiresGeometry(createMeshItem())).toBe(true);
    expect(getPartitionPickId(createMarkerItem(5), 3, 100)).toBe(103);
  });
});

function mappedRecordIndices(partition: StoragePartition): number[] {
  if (!partition.sourceRanges)
    return Array.from(
      { length: partition.recordCount },
      (_, index) => partition.byteOffset / LINE_VERTEX.stride + index
    );
  const records: number[] = [];
  for (const range of partition.sourceRanges) {
    expect(range.targetOffset).toBe(records.length * LINE_VERTEX.stride);
    records.push(
      ...Array.from(
        { length: range.size / LINE_VERTEX.stride },
        (_, index) => range.sourceOffset / LINE_VERTEX.stride + index
      )
    );
  }
  expect(records).toHaveLength(partition.recordCount);
  return records;
}

function inspectConnectedPartition(options: {
  partition: StoragePartition;
  draw: ConnectedLineDrawPartition;
  count: number;
  topology: 'strip' | 'loop';
  capacity: number;
}): { segments: number[]; joins: number[] } {
  const { partition, draw, count, topology, capacity } = options;
  const records = mappedRecordIndices(partition);
  const segments: number[] = [],
    joins: number[] = [];
  expect(partition.recordCount).toBeLessThanOrEqual(capacity);
  expect(partition.byteLength).toBe(partition.recordCount * LINE_VERTEX.stride);
  expect(draw.sourceCount).toBe(count);
  for (let segment = 0; segment < draw.segmentCount; segment += 1) {
    const local = draw.segmentStart + segment;
    const identity = draw.segmentBase + segment;
    expect([records[local], records[(local + 1) % records.length]]).toEqual([identity, (identity + 1) % count]);
    segments.push(identity);
  }
  for (let join = 0; join < draw.joinCount; join += 1) {
    const local = draw.joinStart + join + (topology === 'strip' ? 1 : 0);
    const identity = requiredAt(records, local);
    expect([records[(local + records.length - 1) % records.length], records[(local + 1) % records.length]]).toEqual([
      (identity + count - 1) % count,
      (identity + 1) % count
    ]);
    joins.push(identity);
  }
  return { segments, joins };
}
