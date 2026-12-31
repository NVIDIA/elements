// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { lineJoinCount, lineSegmentCount } from '../algorithms/line-topology.js';
import { maximumStoragePartitionByteLength, planStoragePartitions } from '../gpu/partition.js';
import type { StoragePartition, StoragePartitionSourceRange } from '../gpu/partition.js';
import type { SceneGeometryDevice, SceneGPUDevice } from '../gpu/platform.js';
import { writeSharedInstanceBufferRanges, type SharedInstanceBufferLease } from '../gpu/shared-instance-buffer.js';
import { LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX } from '../records/layouts/built-ins.js';
import { readInBounds } from '../structures/dense-array.js';
import type { RangeInterval } from '../structures/range-interval.js';
import { PICK_UNIFORM_OFFSETS } from './picking/uniform-offsets.js';
import type { LineRenderItem, SceneRenderItem } from './render-items.js';

type PriorAllocation = Pick<SharedInstanceBufferLease, 'bytes' | 'byteLength'>;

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
  previous?: PriorAllocation
): number {
  // A new snapshot can have different records beyond its active prefix.
  const retainedByteLength = previous && previous.bytes === source.bytes ? previous.byteLength : 0;
  return Math.max(source.count * MARKER.stride, retainedByteLength);
}

export function getInstanceAllocation(
  item: SceneRenderItem,
  device: SceneGPUDevice,
  previous?: PriorAllocation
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
  const colorPlane = capacity * 12;
  const initialRanges =
    count < reserved
      ? [
          { offset: 0, size: count * 12 },
          { offset: colorPlane, size: count * 4 }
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
    const positions = { sourceOffset: firstRecord * 12, targetOffset: 0, size: recordCount * 12 };
    const colors = { sourceOffset: colorPlane + firstRecord * 4, targetOffset: positions.size, size: recordCount * 4 };
    return { ...partition, sourceRanges: [positions, colors] };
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

export interface LineInstanceResources {
  readonly instance: SharedInstanceBufferLease;
  linePartitions?: readonly ConnectedLineDrawPartition[];
  lineUploadedByteLength?: number;
}

export function canRetainEmptyLine(item: LineRenderItem, resources: LineInstanceResources | undefined): boolean {
  return item.data.ready && Boolean(item.data.bytes?.byteLength) && resources?.lineUploadedByteLength !== undefined;
}

export function getInitializedLineBytes(
  item: SceneRenderItem,
  instance: SharedInstanceBufferLease
): number | undefined {
  return item.type === 'line' && instance.partitions.length === 1 ? item.data.count * LINE_VERTEX.stride : undefined;
}

export function writeLineInstance(options: {
  readonly bytes: Uint8Array;
  readonly device: SceneGeometryDevice;
  readonly draws: readonly ConnectedLineDrawPartition[] | undefined;
  readonly item: LineRenderItem;
  readonly resources: LineInstanceResources;
}): void {
  const { bytes, device, draws, item, resources } = options;
  resources.linePartitions = draws;
  const lease = resources.instance;
  const initialized = resources.lineUploadedByteLength;
  if (initialized === undefined) {
    writeSharedInstanceBufferRanges({ bytes, device, lease, ranges: item.data.uploadRanges });
    return;
  }
  const activeBytes = item.data.count * LINE_VERTEX.stride;
  const ranges = includeUninitializedLineBytes(item.data.uploadRanges, initialized, activeBytes);
  // Keep the resident prefix up to the first stale record and fill the tail when it becomes visible.
  const uploaded = Math.max(initialized, activeBytes);
  const retained = item.data.uploadRanges.reduce((prefix, { offset, size }) => {
    return offset + size > activeBytes ? Math.min(prefix, Math.max(activeBytes, offset)) : prefix;
  }, uploaded);
  if (retained < uploaded) lease.invalidateCache();
  writeSharedInstanceBufferRanges({ bytes, device, lease, ranges, uploadByteLength: activeBytes });
  resources.lineUploadedByteLength = retained;
}

function includeUninitializedLineBytes(
  ranges: readonly Readonly<RangeInterval>[],
  initialized: number,
  activeBytes: number
): readonly Readonly<RangeInterval>[] {
  if (activeBytes <= initialized) return ranges;
  const lastRange = ranges.at(-1);
  if (lastRange && lastRange.offset <= initialized && lastRange.offset + lastRange.size >= activeBytes) return ranges;
  // A layer count override can reveal published records without a new publication range.
  return [...ranges, { offset: initialized, size: activeBytes - initialized }];
}

function getLineAllocation(
  item: LineRenderItem,
  device: SceneGPUDevice,
  previous: PriorAllocation | undefined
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
  // The reserved prefix already fits a single binding and contains whole primitives.
  const partitions =
    single && byteLength
      ? [{ byteLength, byteOffset: 0, firstRecord: 0, recordCount: byteLength / stride }]
      : planStoragePartitions({ byteLength, device, primitiveRecordCount, stride });
  return {
    byteLength,
    initialRanges: activeBytes < byteLength ? [{ offset: 0, size: activeBytes }] : undefined,
    key: single
      ? `line/${item.topology}/${byteLength / stride}/single`
      : `line/segments/${item.data.count}/${readInBounds(partitions, 0).byteLength}`,
    linePartitions: single
      ? [completeLineDraw(item)]
      : partitions.map(partition => completeLineDraw(item, partition.recordCount, partition.firstRecord)),
    partitions,
    primitiveRecordCount,
    stride
  };
}

function reserveLineBytes(
  { data, topology }: LineRenderItem,
  maximum: number,
  previous: PriorAllocation | undefined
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
  const { count } = item.data;
  const loop = item.topology === 'loop';
  const segments = lineSegmentCount(count, item.topology);
  const length = Math.ceil((segments - (loop ? 0 : 1)) / (maximumRecords - 2));
  const linePartitions = new Array<ConnectedLineDrawPartition>(length);
  const partitions = new Array<StoragePartition>(length);
  // Every segment needs its endpoint. Only a strip's first segment has no preceding join.
  for (let index = 0, offset = 0; offset < segments; index++) {
    const windowOffset = loop || offset > 0 ? 1 : 0;
    const assigned = Math.min(segments - offset, maximumRecords - windowOffset - 1);
    // Each segment owns its starting join, except the first segment of a strip.
    linePartitions[index] = {
      joinCount: assigned + windowOffset - 1,
      joinStart: loop ? 1 : 0,
      segmentBase: offset,
      segmentCount: assigned,
      segmentStart: windowOffset,
      sourceCount: count
    };
    partitions[index] = lineWindow(readInBounds(linePartitions, index));
    offset += assigned;
  }
  return {
    byteLength,
    key: `line/${item.topology}/${count}/${maximumRecords}`,
    linePartitions,
    partitions,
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

// Each window is shorter than the source and crosses the loop seam at most once.
function lineWindow({
  sourceCount: count,
  segmentBase: firstRecord,
  segmentStart,
  segmentCount
}: ConnectedLineDrawPartition): StoragePartition {
  const sourceOffset = firstRecord < segmentStart ? count - 1 : firstRecord - segmentStart;
  const windowCount = segmentCount + segmentStart + 1;
  const contiguous = Math.min(windowCount, count - sourceOffset);
  const ranges = [toStorageSourceRange(sourceOffset, 0, contiguous)];
  if (contiguous < windowCount) ranges.push(toStorageSourceRange(0, contiguous, windowCount - contiguous));
  return {
    byteLength: windowCount * LINE_VERTEX.stride,
    byteOffset: sourceOffset * LINE_VERTEX.stride,
    firstRecord,
    recordCount: windowCount,
    sourceRanges: ranges
  };
}

function toStorageSourceRange(sourceOffset: number, targetOffset: number, count: number): StoragePartitionSourceRange {
  return {
    size: count * LINE_VERTEX.stride,
    sourceOffset: sourceOffset * LINE_VERTEX.stride,
    targetOffset: targetOffset * LINE_VERTEX.stride
  };
}
