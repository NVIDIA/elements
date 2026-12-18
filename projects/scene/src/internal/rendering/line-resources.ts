// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneGeometryDevice } from '../gpu/platform.js';
import { writeSharedInstanceBufferRanges, type SharedInstanceBufferLease } from '../gpu/shared-instance-buffer.js';
import { LINE_VERTEX } from '../records/layouts/built-ins.js';
import type { RangeInterval } from '../structures/range-interval.js';
import type { ConnectedLineDrawPartition } from './instance-partitions.js';
import type { LineRenderItem, SceneRenderItem } from './render-items.js';

interface LineInstance {
  readonly instance: SharedInstanceBufferLease;
  linePartitions?: readonly ConnectedLineDrawPartition[];
  lineUploadedByteLength?: number;
}

export function canRetainEmptyLine(item: LineRenderItem, resources: LineInstance | undefined): boolean {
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
  readonly resources: LineInstance;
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
