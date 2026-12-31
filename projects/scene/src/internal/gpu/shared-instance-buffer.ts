// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ByteTransferIndex, type ByteTransferSpan } from '../structures/byte-transfer-index.js';
import { readInBounds } from '../structures/dense-array.js';
import type { RangeInterval } from '../structures/range-interval.js';
import { planBufferUploads } from './buffer-upload-plan.js';
import { planStoragePartitions, type StoragePartition } from './partition.js';
import { BUFFER_USAGE, type SceneGPUBuffer, type SceneGPUBufferUploadDevice, type SceneGPUDevice } from './platform.js';

export type SharedInstanceBufferDevice = SceneGPUDevice & SceneGPUBufferUploadDevice;

interface SharedInstanceBufferPartition extends StoragePartition {
  readonly buffer: SceneGPUBuffer;
}

export interface SharedInstanceBufferLease {
  /** First partition retained for the single-partition fast path. */
  readonly buffer: SceneGPUBuffer;
  readonly bytes: Uint8Array;
  readonly byteLength: number;
  readonly partitions: readonly SharedInstanceBufferPartition[];
  readonly transferIndex: ByteTransferIndex;
  /** Keeps the lease live while preventing future consumers from treating its bytes as initialized. */
  invalidateCache(): void;
  release(): void;
  tryReassign(bytes: Uint8Array): boolean;
}

interface SharedInstanceBufferEntry {
  readonly byteLength: number;
  readonly key: string;
  readonly partitions: readonly SharedInstanceBufferPartition[];
  cacheEntries?: SnapshotEntries;
  transferIndex?: ByteTransferIndex;
  references: number;
}

interface SharedInstanceBufferOptions {
  readonly byteLength?: number;
  /** Only these portions of a newly allocated snapshot contain active data. */
  readonly initialRanges?: readonly RangeInterval[];
  readonly onValidationError?: (error: unknown) => void;
  readonly partitions?: readonly StoragePartition[];
  readonly primitiveRecordCount?: number;
  readonly stride?: number;
}

interface UploadTarget {
  readonly bytes: Uint8Array;
  readonly device: SharedInstanceBufferDevice;
  readonly lease: SharedInstanceBufferLease;
}

type SnapshotEntries = Map<string, SharedInstanceBufferEntry>;
type SnapshotCache = WeakMap<Uint8Array, SnapshotEntries>;
const deviceCaches = new WeakMap<SharedInstanceBufferDevice, SnapshotCache>();

function entriesFor(cache: SnapshotCache, bytes: Uint8Array) {
  const existing = cache.get(bytes);
  if (existing) return existing;
  const entries = new Map<string, SharedInstanceBufferEntry>();
  cache.set(bytes, entries);
  return entries;
}

/** Acquires bounded GPU storage partitions for an immutable CPU byte snapshot. */
export function acquireSharedInstanceBuffer(
  device: SharedInstanceBufferDevice,
  bytes: Uint8Array,
  options: SharedInstanceBufferOptions = {}
): SharedInstanceBufferLease {
  const resolved = resolveSharedInstanceBufferOptions(device, bytes, options);
  let cache = deviceCaches.get(device);
  if (!cache) deviceCaches.set(device, (cache = new WeakMap()));
  const entries = entriesFor(cache, bytes);
  const { byteLength, key } = resolved;
  const existing = entries.get(key);
  if (existing) {
    existing.references += 1;
    return createLease(existing, bytes, cache);
  }
  return withValidationScope(device, options.onValidationError ?? ignoreValidationError, () => {
    const partitions: SharedInstanceBufferPartition[] = [];
    try {
      for (const partition of resolved.partitions) {
        const buffer = device.createBuffer({
          size: partition.byteLength,
          usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.STORAGE
        });
        partitions.push({ ...partition, buffer });
        if (options.initialRanges) continue;
        // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- @hotpath Each bounded allocation requires one upload.
        device.queue.writeBuffer(buffer, 0, partitionUpload(bytes, partition, resolved.partitions.length === 1));
      }
      const entry = { byteLength, key, partitions, cacheEntries: entries, references: 1 };
      const lease = createLease(entry, bytes, cache);
      if (options.initialRanges)
        writeSharedInstanceBufferRanges({ device, bytes, lease, ranges: options.initialRanges });
      entries.set(key, entry);
      return lease;
    } catch (error) {
      for (const partition of partitions) partition.buffer.destroy();
      throw error;
    }
  });
}

/** Routes one byte update across every intersecting GPU partition. */
export function writeSharedInstanceBuffer(options: UploadTarget & { readonly range: Readonly<RangeInterval> }): void {
  writeRange(options, options.range);
}

function writeRange(options: UploadTarget, range: Readonly<RangeInterval>): void {
  const { bytes, device, lease } = options;
  if (writeSinglePartition(options, range)) return;
  const rangeEnd = Math.min(range.offset + range.size, lease.byteLength);
  const start = Math.max(0, range.offset);
  if (start >= rangeEnd) return;
  // eslint-disable-next-line max-params -- @hotpath Numeric arguments avoid allocating an object for every GPU write.
  lease.transferIndex.forEachIntersection(start, rangeEnd - start, (target, sourceOffset, targetOffset, size) => {
    device.queue.writeBuffer(
      readInBounds(lease.partitions, target).buffer,
      targetOffset,
      bytes.subarray(sourceOffset, sourceOffset + size)
    );
  });
}

/** Plans a dirty range union before routing writes into duplicated or wrapped GPU partitions. */
export function writeSharedInstanceBufferRanges(
  options: UploadTarget & {
    readonly uploadByteLength?: number;
    readonly ranges: readonly Readonly<RangeInterval>[];
  }
): void {
  if (options.ranges.length === 0) return;
  const ranges = planBufferUploads({
    byteLength: options.uploadByteLength ?? options.lease.byteLength,
    ranges: options.ranges
  });
  for (const range of ranges) writeRange(options, range);
}

function writeSinglePartition({ bytes, device, lease }: UploadTarget, range: Readonly<RangeInterval>): boolean {
  if (lease.partitions.length !== 1) return false;
  const partition = readInBounds(lease.partitions, 0);
  if (partition.sourceRanges) return false;
  if (
    partition.byteOffset === 0 &&
    partition.byteLength === lease.byteLength &&
    range.offset === 0 &&
    range.size >= lease.byteLength &&
    bytes.byteLength === lease.byteLength
  ) {
    device.queue.writeBuffer(lease.buffer, 0, bytes);
    return true;
  }
  const start = Math.max(range.offset, partition.byteOffset);
  const end = Math.min(range.offset + range.size, lease.byteLength, partition.byteOffset + partition.byteLength);
  if (start < end) device.queue.writeBuffer(partition.buffer, start - partition.byteOffset, bytes.subarray(start, end));
  return true;
}

function resolveSharedInstanceBufferOptions(
  device: SharedInstanceBufferDevice,
  bytes: Uint8Array,
  options: SharedInstanceBufferOptions
) {
  const byteLength = options.byteLength ?? bytes.byteLength;
  const stride = options.stride ?? byteLength;
  const primitiveRecordCount = options.primitiveRecordCount ?? 1;
  if (byteLength <= 0 || byteLength > bytes.byteLength) {
    throw new RangeError('Shared instance buffer length must be positive and within its byte snapshot.');
  }
  const partitions = options.partitions ?? planStoragePartitions({ byteLength, device, primitiveRecordCount, stride });
  if (partitions.length === 0) throw new RangeError('A shared instance buffer must have at least one partition.');
  const initialized = options.initialRanges?.map(range => `${range.offset},${range.size}`).join(';') ?? 'full';
  return {
    byteLength,
    key: `${byteLength}/${stride}/${primitiveRecordCount}/${partitionSignature(partitions)}/${initialized}`,
    partitions
  };
}

function createLease(
  entry: SharedInstanceBufferEntry,
  bytes: Uint8Array,
  cache: SnapshotCache
): SharedInstanceBufferLease {
  let released = false;
  let source = bytes;
  const { byteLength, key } = entry;
  return {
    buffer: readInBounds(entry.partitions, 0).buffer,
    byteLength,
    get bytes() {
      return source;
    },
    partitions: entry.partitions,
    get transferIndex() {
      return (entry.transferIndex ??= createTransferIndex(entry.partitions));
    },
    invalidateCache: () => {
      if (released || !entry.cacheEntries) return;
      entry.cacheEntries.delete(key);
      entry.cacheEntries = undefined;
    },
    release: () => {
      if (released) return;
      released = true;
      entry.references -= 1;
      if (entry.references !== 0) return;
      entry.cacheEntries?.delete(key);
      for (const partition of entry.partitions) partition.buffer.destroy();
    },
    tryReassign: next => {
      if (next === source) return !released;
      if (released || entry.references !== 1 || next.byteLength !== source.byteLength) return false;
      if (entry.cacheEntries) {
        const entries = entriesFor(cache, next);
        if (entries.has(key)) return false;
        entry.cacheEntries.delete(key);
        entries.set(key, entry);
        entry.cacheEntries = entries;
      }
      source = next;
      return true;
    }
  };
}

function createTransferIndex(partitions: readonly StoragePartition[]): ByteTransferIndex {
  const spans: ByteTransferSpan[] = [];
  for (const [target, partition] of partitions.entries()) {
    if (partition.sourceRanges) {
      for (const range of partition.sourceRanges) spans.push({ ...range, target });
    } else {
      spans.push({ sourceOffset: partition.byteOffset, target, targetOffset: 0, size: partition.byteLength });
    }
  }
  return new ByteTransferIndex(spans);
}

function partitionUpload(bytes: Uint8Array, partition: StoragePartition, onlyPartition: boolean): Uint8Array {
  const ranges = partition.sourceRanges;
  if (!ranges) {
    return onlyPartition && partition.byteLength === bytes.byteLength
      ? bytes
      : bytes.subarray(partition.byteOffset, partition.byteOffset + partition.byteLength);
  }
  const upload = new Uint8Array(partition.byteLength);
  for (const { sourceOffset, targetOffset, size } of ranges)
    upload.set(bytes.subarray(sourceOffset, sourceOffset + size), targetOffset);
  return upload;
}

function partitionSignature(partitions: readonly StoragePartition[]): string {
  return partitions
    .map(partition => {
      const ranges = partition.sourceRanges
        ?.map(range => `${range.sourceOffset},${range.targetOffset},${range.size}`)
        .join(':');
      return `${partition.byteOffset},${partition.byteLength},${partition.firstRecord},${partition.recordCount},${ranges ?? ''}`;
    })
    .join(';');
}

function withValidationScope<T>(
  device: SharedInstanceBufferDevice,
  onValidationError: (error: unknown) => void,
  operation: () => T
): T {
  if (!device.pushErrorScope || !device.popErrorScope) return operation();
  device.pushErrorScope('validation');
  try {
    return operation();
  } finally {
    void device.popErrorScope().then(error => {
      if (error !== null) onValidationError(error);
    }, onValidationError);
  }
}

const ignoreValidationError = () => undefined;
