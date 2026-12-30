// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getPackedRecordState, type AnyPackedRecordSource } from '../../records/packed-record-source.js';
import { publishPackedSourceGeneration, type PackedPublicationState } from '../../records/packed-source-publication.js';
import type { Registration } from '../../structures/registration.js';
import type { PreparedMarkerSnapshot } from '../markers/instance-buffer.js';
import type { PreparedVertexSnapshot, VertexStreamBuffer } from '../streaming/vertex-stream.js';

interface RecordTarget<Snapshot> {
  replace(bytes: Uint8Array | null, count?: number): void;
  replacePrepared(bytes: Uint8Array, snapshot: Snapshot, count: number): void;
  createPreparedSnapshot(): Snapshot | null;
}

/** Each target checks layout or primitive compatibility before sharing a generation. */
function createReplacer<Snapshot, Source extends AnyPackedRecordSource = AnyPackedRecordSource>(label: string) {
  const cache = new WeakMap<AnyPackedRecordSource, { snapshot: Snapshot; version: number }>();
  return (target: RecordTarget<Snapshot>, source: Source | null, count?: number): number => {
    if (source === null) {
      target.replace(null);
      return 0;
    }
    const active = count ?? source.count;
    const state = getPackedRecordState(source);
    if (!state) throw new TypeError(`Packed ${label} source state is unavailable.`);
    const { bytes, cacheable, version } = state;
    const prepared = cacheable && cache.get(source);
    if (prepared && prepared.version === version) {
      target.replacePrepared(bytes, prepared.snapshot, active);
      return active;
    }
    target.replace(bytes, active);
    const snapshot = cacheable && target.createPreparedSnapshot();
    if (snapshot) cache.set(source, { snapshot, version });
    return active;
  };
}

export const replacePreparedMarkerSource = createReplacer<PreparedMarkerSnapshot, AnyPackedRecordSource<'marker'>>(
  'marker'
);
export const replacePreparedVertexSource = createReplacer<PreparedVertexSnapshot>('vertex');

/** Updates replacement state before taking the buffer-owned snapshot. */
export function captureLayerSource<State extends PackedPublicationState>(
  state: State,
  source: State['source'],
  replace: (buffer: State['buffer'], source: State['source']) => number
): number {
  state.source = source;
  state.publicationError = false;
  return replace(state.buffer, source);
}

/** Keep source replacement and independent count limits identical across all vertex layouts. */
export function vertexLayerControls<State extends PackedPublicationState & { buffer: VertexStreamBuffer }, Data>(
  capture: (layer: HTMLElement, mode: 'read' | 'take') => Data,
  layers: { states: Registration<HTMLElement, State>; changed: (layer: HTMLElement, state: State) => void },
  hooks: { check: (state: State, source: State['source']) => void; replaced?: (state: State) => void }
) {
  const { states, changed } = layers;
  return {
    ...states.readers(capture),
    getSource: states.select('source'),
    setSource: (layer: HTMLElement, source: State['source']) => {
      const state = states.require(layer);
      hooks.check(state, source);
      state.sourceCount = captureLayerSource(state, source, replacePreparedVertexSource);
      hooks.replaced?.(state);
      state.sourceVersion = publishPackedSourceGeneration(source);
      changed(layer, state);
    },
    getCount: (layer: HTMLElement) => states.require(layer).buffer.count,
    setCount(layer: HTMLElement, count: number | undefined) {
      const state = states.require(layer);
      state.buffer.setCount(count);
      changed(layer, state);
    }
  };
}
