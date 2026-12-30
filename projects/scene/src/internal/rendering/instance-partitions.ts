// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { lineJoinCount, lineSegmentCount } from '../algorithms/line-topology.js';
import { maximumStoragePartitionByteLength, planStoragePartitions } from '../gpu/partition.js';
import type { StoragePartition, StoragePartitionSourceRange } from '../gpu/partition.js';
import type { SceneGPUDevice } from '../gpu/platform.js';
import type { SharedInstanceBufferLease } from '../gpu/shared-instance-buffer.js';
import { LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX } from '../records/layouts/built-ins.js';
import type { RangeInterval } from '../structures/range-interval.js';
import { PICK_UNIFORM_OFFSETS } from './picking/uniform-offsets.js';
import type { LineRenderItem, SceneRenderItem } from './render-items.js';

export interface ConnectedLineDrawPartition {
  readonly joinCount: number;
  readonly joinStart: number;
  readonly segmentBase: number;
  readonly segmentCount: number;
  readonly segmentStart: number;
  readonly sourceCount: number;
}

export interface InstanceAllocation {
  readonly byteLength: number;
  readonly key: string;
  readonly initialRanges?: readonly RangeInterval[];
  readonly linePartitions?: readonly ConnectedLineDrawPartition[];
  readonly partitions?: readonly StoragePartition[];
  readonly primitiveRecordCount: number;
  readonly stride: number;
}

export function getMarkerInstanceByteLength(
  source: { readonly bytes: Uint8Array | null; readonly count: number },
  previous?: Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'>
): number {
  // A new snapshot can have different records beyond its active prefix.
  const retainedByteLength = previous && previous.bytes === source.bytes ? previous.byteLength : 0;
  return Math.max(source.count * MARKER.stride, retainedByteLength);
}

export function getInstanceAllocation(
  item: SceneRenderItem,
  device: SceneGPUDevice,
  previous?: Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'>
): InstanceAllocation {
  if (item.type === 'mesh') throw new TypeError('Mesh geometry uses its own instance partition owner.');
  if (item.type === 'line') return getLineAllocation(item, device, previous);
  if (item.type === 'point' && item.data.planar) return getPlanarAllocation(item.data, device);
  const marker = item.type === 'marker';
  const stride = marker ? MARKER.stride : item.type === 'point' ? POINT.stride : TRIANGLE_VERTEX.stride;
  const byteLength = marker ? getMarkerInstanceByteLength(item.data, previous) : item.data.count * stride;
  return {
    byteLength,
    key: marker ? `marker/${byteLength}` : `${item.type}/${item.data.count}`,
    primitiveRecordCount: item.type === 'triangle' ? 3 : 1,
    stride
  };
}

export function partitionHasActiveRecords(
  item: SceneRenderItem,
  partition: Pick<StoragePartition, 'firstRecord'>
): boolean {
  if (item.type === 'line') return item.data.count > 0;
  return item.type !== 'marker' || partition.firstRecord < item.data.count;
}

export function getActivePartitionRecordCount(
  count: number,
  { firstRecord, recordCount }: Pick<StoragePartition, 'firstRecord' | 'recordCount'>
): number {
  return Math.max(0, Math.min(recordCount, count - firstRecord));
}

function getPlanarAllocation(
  { count, capacity, countLimit }: { count: number; capacity: number; countLimit?: number },
  device: SceneGPUDevice
): InstanceAllocation {
  const stride = POINT.stride;
  const byteLength = capacity * stride;
  // Shader color offsets depend on the bound storage size. Keep it stable across scans.
  const reserved = countLimit ?? capacity;
  const initialRanges =
    count < reserved
      ? [
          { offset: 0, size: count * 12 },
          { offset: capacity * 12, size: count * 4 }
        ]
      : undefined;
  const allocation = {
    byteLength,
    key: `planar/${capacity}/${reserved}`,
    initialRanges,
    primitiveRecordCount: 1,
    stride
  };
  if (reserved === capacity && byteLength <= maximumStoragePartitionByteLength(device)) return allocation;

  // Each GPU partition stores its own position plane followed by its color plane.
  const partitions = planStoragePartitions({ device, byteLength: reserved * stride, stride }).map(partition => {
    const { firstRecord, recordCount } = partition;
    return {
      ...partition,
      sourceRanges: [
        { sourceOffset: firstRecord * 12, targetOffset: 0, size: recordCount * 12 },
        {
          sourceOffset: capacity * 12 + firstRecord * 4,
          targetOffset: recordCount * 12,
          size: recordCount * 4
        }
      ]
    };
  });
  return { ...allocation, partitions };
}

export function getPartitionPickId(item: SceneRenderItem, firstRecord: number, pickId: number): number {
  if (item.type === 'line') return pickId;
  return pickId + (item.type === 'triangle' ? firstRecord / 3 : firstRecord);
}

export function getPickUniformOffset(item: SceneRenderItem): number {
  if (item.type === 'marker') return PICK_UNIFORM_OFFSETS.marker;
  return item.type === 'line' ? PICK_UNIFORM_OFFSETS.line : PICK_UNIFORM_OFFSETS.stream;
}

export function writeInstancePartitionUniforms(
  uniforms: Float32Array,
  options: {
    readonly item: SceneRenderItem;
    readonly line: ConnectedLineDrawPartition | undefined;
    readonly recordCount: number;
  }
): void {
  uniforms[36] = options.recordCount;
  if (options.item.type !== 'line') return;
  const { line } = options;
  if (!line) throw new TypeError('Connected line partition metadata is unavailable.');
  uniforms.set(
    [line.sourceCount, line.segmentStart, line.segmentCount, line.joinStart, line.joinCount, line.segmentBase],
    39
  );
}

function getLineAllocation(
  item: LineRenderItem,
  device: SceneGPUDevice,
  previous: Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'> | undefined
): InstanceAllocation {
  const stride = LINE_VERTEX.stride;
  const maximum = maximumStoragePartitionByteLength(device);
  const activeBytes = item.data.count * stride;
  const single = activeBytes <= maximum;
  if (!single && item.topology !== 'segments') {
    return getConnectedLineAllocation(item, activeBytes, Math.floor(maximum / stride));
  }
  const byteLength = single ? reserveLineBytes(item, maximum, previous) : activeBytes;
  const primitiveRecordCount = item.topology === 'segments' ? 2 : Math.max(1, byteLength / stride);
  const partitions = lineStorage({ byteLength, device, primitiveRecordCount, stride }, single);
  return {
    byteLength,
    initialRanges: activeBytes < byteLength ? [{ offset: 0, size: activeBytes }] : undefined,
    key: single
      ? `line/${item.topology}/${byteLength / stride}/single`
      : `line/segments/${item.data.count}/${partitions[0]?.byteLength ?? 0}`,
    linePartitions: single
      ? [completeLineDraw(item)]
      : partitions.map(partition => completeLineDraw(item, partition.recordCount, partition.firstRecord)),
    partitions,
    primitiveRecordCount,
    stride
  };
}

// The reserved single allocation is already aligned and checked against the device limit.
function lineStorage(options: Parameters<typeof planStoragePartitions>[0], single: boolean): StoragePartition[] {
  const { byteLength, stride } = options;
  if (!single || !byteLength) return planStoragePartitions(options);
  return [{ byteLength, byteOffset: 0, firstRecord: 0, recordCount: byteLength / stride }];
}

function reserveLineBytes(
  { data, topology }: LineRenderItem,
  maximum: number,
  previous: Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'> | undefined
): number {
  const { bytes, capacity, count, countLimit } = data;
  const stride = LINE_VERTEX.stride;
  const block = topology === 'segments' ? 2 * stride : stride;
  const requested = (countLimit ?? capacity) * stride;
  const reserved = requested - (requested % block);
  const retained = previous && previous.bytes.byteLength === bytes?.byteLength ? previous.byteLength : 0;
  const available = Math.max(count * stride, retained <= maximum ? retained : 0, reserved <= maximum ? reserved : 0);
  return available - (available % block);
}

function getConnectedLineAllocation(
  item: LineRenderItem,
  byteLength: number,
  maximumRecords: number
): InstanceAllocation {
  if (maximumRecords < 3) {
    throw new RangeError('The device cannot bind the records required for one connected line segment.');
  }
  // Source capture checks line records; this path has count > maximumRecords >= 3.
  const planned = planConnectedLinePartitions(item, maximumRecords);
  return {
    byteLength,
    key: `line/${item.topology}/${item.data.count}/${maximumRecords}`,
    ...planned,
    primitiveRecordCount: 1,
    stride: LINE_VERTEX.stride
  };
}

function completeLineDraw(item: LineRenderItem, count = item.data.count, firstRecord = 0): ConnectedLineDrawPartition {
  return {
    joinCount: lineJoinCount(count, item.topology),
    joinStart: 0,
    segmentBase: lineSegmentCount(firstRecord, item.topology),
    segmentCount: lineSegmentCount(count, item.topology),
    segmentStart: 0,
    sourceCount: item.data.count
  };
}

function planConnectedLinePartitions(
  item: LineRenderItem,
  capacity: number
): { linePartitions: ConnectedLineDrawPartition[]; partitions: StoragePartition[] } {
  const count = item.data.count;
  const loop = item.topology === 'loop';
  const segments = lineSegmentCount(count, item.topology);
  const length = Math.ceil((segments - (loop ? 0 : 1)) / (capacity - 2));
  const linePartitions = new Array<ConnectedLineDrawPartition>(length);
  const partitions = new Array<StoragePartition>(length);
  // Every segment needs its endpoint. Only a strip's first segment has no preceding join.
  for (let index = 0, offset = 0; offset < segments; index++) {
    const windowOffset = loop || offset > 0 ? 1 : 0;
    const assigned = Math.min(segments - offset, capacity - windowOffset - 1);
    const windowCount = assigned + windowOffset + 1;
    const sourceOffset = offset < windowOffset ? count - 1 : offset - windowOffset;
    // Each segment owns its starting join, except the first segment of a strip.
    linePartitions[index] = {
      joinCount: assigned + windowOffset - 1,
      joinStart: loop ? 1 : 0,
      segmentBase: offset,
      segmentCount: assigned,
      segmentStart: windowOffset,
      sourceCount: count
    };
    partitions[index] = {
      byteLength: windowCount * LINE_VERTEX.stride,
      byteOffset: sourceOffset * LINE_VERTEX.stride,
      firstRecord: offset,
      recordCount: windowCount,
      sourceRanges: lineWindowRanges(count, sourceOffset, windowCount)
    };
    offset += assigned;
  }
  return { linePartitions, partitions };
}

// Each window is shorter than the source and crosses the loop seam at most once.
function lineWindowRanges(count: number, sourceOffset: number, windowCount: number) {
  const contiguous = Math.min(windowCount, count - sourceOffset);
  const ranges = [toStorageSourceRange(sourceOffset, 0, contiguous)];
  if (contiguous < windowCount) ranges.push(toStorageSourceRange(0, contiguous, windowCount - contiguous));
  return ranges;
}

function toStorageSourceRange(sourceOffset: number, targetOffset: number, count: number): StoragePartitionSourceRange {
  return {
    size: count * LINE_VERTEX.stride,
    sourceOffset: sourceOffset * LINE_VERTEX.stride,
    targetOffset: targetOffset * LINE_VERTEX.stride
  };
}
