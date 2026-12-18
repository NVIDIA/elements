// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  partitionSequence,
  mapSequenceSourceRanges,
  type SequencePartitionOptions
} from '../algorithms/sequence-partitioning.js';
import { maximumStoragePartitionByteLength, planStoragePartitions } from '../gpu/partition.js';
import type { StoragePartition, StoragePartitionSourceRange } from '../gpu/partition.js';
import type { SceneGPUDevice } from '../gpu/platform.js';
import type { SharedInstanceBufferLease } from '../gpu/shared-instance-buffer.js';
import type { RangeInterval } from '../structures/range-interval.js';
import { lineJoinCount, lineSegmentCount } from '../algorithms/line-topology.js';
import { LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX } from '../records/layouts/built-ins.js';
import { PICK_UNIFORM_OFFSETS } from './picking/uniform-offsets.js';
import type { LineRenderItem, SceneRenderItem } from './render-items.js';
import { isMarkerRenderItem } from './render-items.js';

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
  if (isMarkerRenderItem(item)) {
    const byteLength = getMarkerInstanceByteLength(item.data, previous);
    return {
      byteLength,
      key: `marker/${byteLength}`,
      primitiveRecordCount: 1,
      stride: MARKER.stride
    };
  }
  if (item.type === 'mesh') throw new TypeError('Mesh geometry uses its own instance partition owner.');
  if (item.type === 'line') return getLineAllocation(item, device, previous);
  if (item.type === 'point' && item.data.planar) return getPlanarAllocation(item.data, device);
  const stride = item.type === 'point' ? POINT.stride : TRIANGLE_VERTEX.stride;
  const primitiveRecordCount = item.type === 'triangle' ? 3 : 1;
  return {
    byteLength: item.data.count * stride,
    key: `${item.type}/${item.data.count}`,
    primitiveRecordCount,
    stride
  };
}

export function partitionHasActiveRecords(
  item: SceneRenderItem,
  partition: Pick<StoragePartition, 'firstRecord'>
): boolean {
  if (item.type === 'line') return item.data.count > 0;
  return !isMarkerRenderItem(item) || partition.firstRecord < item.data.count;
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
        { sourceByteOffset: firstRecord * 12, targetByteOffset: 0, byteLength: recordCount * 12 },
        {
          sourceByteOffset: capacity * 12 + firstRecord * 4,
          targetByteOffset: recordCount * 12,
          byteLength: recordCount * 4
        }
      ]
    };
  });
  return { ...allocation, partitions };
}

export function getPartitionPickId(item: SceneRenderItem, firstRecord: number, pickId: number): number {
  if (item.type === 'line') return pickId;
  if (item.type === 'point') return pickId + firstRecord;
  return pickId + (item.type === 'triangle' ? firstRecord / 3 : firstRecord);
}

export function getPickUniformOffset(item: SceneRenderItem): number {
  if (isMarkerRenderItem(item)) return PICK_UNIFORM_OFFSETS.marker;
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
  const maximum = maximumStoragePartitionByteLength(device);
  const byteLength = item.data.count * LINE_VERTEX.stride;
  if (byteLength <= maximum) return getSingleLineAllocation({ item, device, maximum, previous });
  if (item.topology === 'segments') return getSegmentLineAllocation(item, device, byteLength);
  return getConnectedLineAllocation(item, byteLength, Math.floor(maximum / LINE_VERTEX.stride));
}

function getSingleLineAllocation(options: {
  readonly item: LineRenderItem;
  readonly device: SceneGPUDevice;
  readonly maximum: number;
  readonly previous?: Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'>;
}): InstanceAllocation {
  const { item, device, maximum, previous } = options;
  const stride = LINE_VERTEX.stride;
  const { bytes, capacity, count, countLimit } = item.data;
  const activeBytes = count * stride;
  const block = item.topology === 'segments' ? 2 * stride : stride;
  const requested = (countLimit ?? capacity) * stride;
  const reserved = requested - (requested % block);
  const retained = previous && previous.bytes.byteLength === bytes?.byteLength ? previous.byteLength : 0;
  const available = Math.max(activeBytes, retained <= maximum ? retained : 0, reserved <= maximum ? reserved : 0);
  const byteLength = available - (available % block);
  const primitiveRecordCount = item.topology === 'segments' ? 2 : Math.max(1, byteLength / stride);
  return {
    byteLength,
    initialRanges: activeBytes < byteLength ? [{ offset: 0, size: activeBytes }] : undefined,
    key: `line/${item.topology}/${byteLength / stride}/single`,
    linePartitions: [completeConnectedLineDraw(item)],
    partitions: planStoragePartitions({ byteLength, device, primitiveRecordCount, stride }),
    primitiveRecordCount,
    stride
  };
}

function getSegmentLineAllocation(
  item: LineRenderItem,
  device: SceneGPUDevice,
  byteLength: number
): InstanceAllocation {
  const partitions = planStoragePartitions({
    byteLength,
    device,
    primitiveRecordCount: 2,
    stride: LINE_VERTEX.stride
  });
  return {
    byteLength,
    key: `line/segments/${item.data.count}/${partitions[0]?.byteLength ?? 0}`,
    linePartitions: partitions.map(partition => ({
      joinCount: 0,
      joinStart: 0,
      segmentBase: lineSegmentCount(partition.firstRecord, 'segments'),
      segmentCount: lineSegmentCount(partition.recordCount, 'segments'),
      segmentStart: 0,
      sourceCount: item.data.count
    })),
    partitions,
    primitiveRecordCount: 2,
    stride: LINE_VERTEX.stride
  };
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

function completeConnectedLineDraw(item: LineRenderItem): ConnectedLineDrawPartition {
  return {
    joinCount: lineJoinCount(item.data.count, item.topology),
    joinStart: 0,
    segmentBase: 0,
    segmentCount: lineSegmentCount(item.data.count, item.topology),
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
  const partitionLimit = Math.ceil(count / (capacity - 2));
  const linePartitions = new Array<ConnectedLineDrawPartition>(partitionLimit);
  const partitions = new Array<StoragePartition>(partitionLimit);
  let partitionCount = 0;
  const options: SequencePartitionOptions = {
    count: lineSegmentCount(count, item.topology),
    sourceCount: count,
    capacity,
    before: 1,
    after: 1,
    boundary: loop ? 'wrap' : 'clamp'
  };
  partitionSequence(options, appendPartition);
  linePartitions.length = partitionCount;
  partitions.length = partitionCount;
  return { linePartitions, partitions };

  // eslint-disable-next-line max-params -- @hotpath Scalar spans avoid allocating temporary partition objects.
  function appendPartition(
    offset: number,
    assigned: number,
    windowOffset: number,
    windowCount: number,
    sourceOffset: number
  ): void {
    // Each segment owns its starting join, except the first segment of a strip.
    linePartitions[partitionCount] = {
      joinCount: assigned - (!loop && offset === 0 ? 1 : 0),
      joinStart: loop ? 1 : 0,
      segmentBase: offset,
      segmentCount: assigned,
      segmentStart: windowOffset,
      sourceCount: count
    };
    partitions[partitionCount++] = {
      byteLength: windowCount * LINE_VERTEX.stride,
      byteOffset: sourceOffset * LINE_VERTEX.stride,
      firstRecord: offset,
      recordCount: windowCount,
      sourceRanges: mapSequenceSourceRanges(count, sourceOffset, windowCount, toStorageSourceRange)
    };
  }
}

function toStorageSourceRange(sourceOffset: number, targetOffset: number, count: number): StoragePartitionSourceRange {
  return {
    byteLength: count * LINE_VERTEX.stride,
    sourceByteOffset: sourceOffset * LINE_VERTEX.stride,
    targetByteOffset: targetOffset * LINE_VERTEX.stride
  };
}
