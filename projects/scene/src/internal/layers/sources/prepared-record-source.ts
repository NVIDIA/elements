// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getPackedRecordState, type AnyPackedRecordSource } from '../../records/packed-record-source.js';
import type { PreparedMarkerSnapshot } from '../markers/instance-buffer.js';
import type { PreparedVertexSnapshot } from '../streaming/vertex-stream.js';

interface RecordTarget<Snapshot> {
  replace(bytes: Uint8Array | null, count?: number): void;
  replacePrepared(bytes: Uint8Array, snapshot: Snapshot, count: number): void;
  createPreparedSnapshot(): Snapshot | null;
}

/** Each target checks layout or primitive compatibility before sharing a generation. */
function createReplacer<Snapshot, Source extends AnyPackedRecordSource = AnyPackedRecordSource>(label: string) {
  const cache = new WeakMap<AnyPackedRecordSource, { snapshot: Snapshot; version: number }>();
  return (target: RecordTarget<Snapshot>, source: Source | null, count?: number): void => {
    if (source === null) return target.replace(null);
    const active = count ?? source.count;
    const state = getPackedRecordState(source);
    if (!state) throw new TypeError(`Packed ${label} source state is unavailable.`);
    const { bytes, cacheable, version } = state;
    const prepared = cacheable && cache.get(source);
    if (prepared && prepared.version === version) return target.replacePrepared(bytes, prepared.snapshot, active);
    target.replace(bytes, active);
    const snapshot = cacheable && target.createPreparedSnapshot();
    if (snapshot) cache.set(source, { snapshot, version });
  };
}

export const replacePreparedMarkerSource = createReplacer<PreparedMarkerSnapshot, AnyPackedRecordSource<'marker'>>(
  'marker'
);
export const replacePreparedVertexSource = createReplacer<PreparedVertexSnapshot>('vertex');
