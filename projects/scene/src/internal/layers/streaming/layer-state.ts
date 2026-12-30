// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  lineCountIsValid,
  lineSegmentCount,
  lineSegmentStart,
  type LineTopology
} from '../../algorithms/line-topology.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { bindSceneAccessor } from '../../dom/bind-accessor.js';
import { LINE_VERTEX } from '../../records/layouts/built-ins.js';
import type { LayoutDescriptor } from '../../records/layouts/define-layout.js';
import {
  CAN_DEFER_PACKED_RECORDS,
  DEFER_PACKED_RECORDS,
  PRESERVE_DEFERRED_RECORD_TAIL
} from '../../records/packed-record-buffer.js';
import type * as sources from '../../records/packed-record-source.js';
import { getPackedRecordKind, isPackedRecordSource } from '../../records/packed-record-source.js';
import {
  commitPackedSourceCount,
  EMPTY_PUBLICATION,
  type PackedPublicationState,
  packedLayers,
  publishPackedSourceGeneration
} from '../../records/packed-source-publication.js';
import { lineRecordFlags, normalizeLineTopology, normalizeLineWidthUnit, type LineWidthUnit } from '../lines/data.js';
import type { PointBuffer } from '../points/buffer.js';
import { vertexLayerControls } from '../sources/prepared-record-source.js';
import { VertexStreamBuffer, type PlanarPoints, type VertexStreamRenderData } from './vertex-stream.js';

export type StreamingLayerKind = 'point' | 'line' | 'triangle';

interface StreamingLayerOptions {
  readonly kind: StreamingLayerKind;
  readonly layout: LayoutDescriptor;
  readonly countDivisor?: number;
  readonly topology?: LineTopology;
  readonly widthUnit?: LineWidthUnit;
  /** Internal ID-pass participation. It deliberately has no element API. */
  readonly pickable?: boolean;
  /** Internal color-pass depth bias. It deliberately has no element API. */
  readonly depthBias?: boolean;
}

interface StreamProperties {
  readonly kind: StreamingLayerKind;
  readonly depthBias: boolean;
  readonly pickable: boolean;
  topology: LineTopology;
  widthUnit: LineWidthUnit;
}

export type StreamingLayerRenderData = VertexStreamRenderData & Readonly<StreamProperties>;

interface StreamingLayerState extends PackedPublicationState, StreamProperties {
  readonly buffer: VertexStreamBuffer;
  preparedPlanar?: PlanarAction;
  source: StreamingLayerSource | null;
}

type PlanarAction = (action: 'publish' | 'cancel') => boolean;

export interface PreparedPlanarPublication {
  publish(): boolean;
  cancel(): void;
}

export type StreamingLayerSource = sources.AnyPackedRecordSource;

const layers = packedLayers<StreamingLayerState, PlanarPoints>({
  kind: 'streaming',
  strideError: 'Streamed vertex bytes must align to the layout stride.',
  valueError: 'Streamed vertex fields contain invalid values.',
  beforePublish: markSourcePublication,
  capture: (state, publication, planar) => {
    const { bytes, resolved } = publication;
    if (planar) return state.buffer.capturePlanar(bytes, planar, resolved.activeCount);
    return lineCountIsValidForState(state, resolved.activeCount) && state.buffer.capturePublication(bytes, publication);
  },
  diagnose: updateDataDiagnostics
});
const { states, changed, diagnose } = layers;

// Planar publication bypasses producer versions. Track publication across all consumers of the source.
const sourcePublications = new WeakMap<StreamingLayerSource, object>();
const RECORD_KINDS: Readonly<Record<StreamingLayerKind, sources.PackedRecordKind>> = {
  line: 'line-vertex',
  point: 'point',
  triangle: 'triangle-vertex'
};

export function registerStreamingLayer(layer: HTMLElement, options: StreamingLayerOptions): void {
  states.set(layer, {
    ...EMPTY_PUBLICATION,
    buffer: new VertexStreamBuffer(options.layout, {
      requireCountMultipleOf: options.countDivisor,
      classify: options.kind === 'line' && options.layout === LINE_VERTEX ? lineRecordFlags : undefined
    }),
    depthBias: options.depthBias ?? false,
    kind: options.kind,
    pickable: options.pickable ?? true,
    topology: options.topology ?? 'strip',
    widthUnit: options.widthUnit ?? 'world'
  });
}

export const streamingLayers = vertexLayerControls(captureRenderData, layers, {
  check: (state, source) => {
    assertMatchingSource(state.kind, source);
    state.preparedPlanar = undefined;
  }
});

export function publishPlanarPoints(layer: HTMLElement, source: PointBuffer, planar: PlanarPoints): void {
  const state = states.require(layer);
  assertSeparatePlanarStorage(state.buffer, planar);
  if (source[DEFER_PACKED_RECORDS](() => state.buffer.capturePlanes(planar, source.count))) {
    finishPlanarPublication(layer, state, source);
    return;
  }

  publishStreamingLayer(layer, { count: source.count }, planar);
}

export function preparePlanarPoints(
  layer: HTMLElement,
  source: PointBuffer,
  planar: PlanarPoints
): PreparedPlanarPublication | undefined {
  const state = states.require(layer);
  assertSeparatePlanarStorage(state.buffer, planar);
  state.preparedPlanar = undefined;
  if (!source[CAN_DEFER_PACKED_RECORDS]) return;
  const flags = state.buffer.preparePlanes(planar, source.count);
  if (!flags) return;
  source[PRESERVE_DEFERRED_RECORD_TAIL]();
  const publication = sourcePublications.get(source) ?? {};
  sourcePublications.set(source, publication);
  const layerVersion = state.buffer.getVersion();
  const sourceVersion = source.version;
  const apply: PlanarAction = action => {
    if (states.get(layer) !== state || state.preparedPlanar !== apply) return false;
    state.preparedPlanar = undefined;
    if (
      action === 'cancel' ||
      state.source !== source ||
      source.version !== sourceVersion ||
      sourcePublications.get(source) !== publication ||
      state.buffer.getVersion() !== layerVersion ||
      !source[CAN_DEFER_PACKED_RECORDS]
    )
      return false;
    const accepted = source[DEFER_PACKED_RECORDS](() => state.buffer.publishPreparedPlanes(flags, source.count));
    if (accepted) finishPlanarPublication(layer, state, source);
    return accepted;
  };
  state.preparedPlanar = apply;
  return createPlanarPublicationHandle(new WeakRef(apply));
}

// The layer owns its pending operation. A retained handle must not pin the layer or source.
function createPlanarPublicationHandle(target: WeakRef<PlanarAction>): PreparedPlanarPublication {
  return {
    publish: () => target.deref()?.('publish') ?? false,
    cancel() {
      target.deref()?.('cancel');
    }
  };
}

function assertSeparatePlanarStorage(buffer: VertexStreamBuffer, { xyz, rgba }: PlanarPoints): void {
  const storage = buffer.source?.buffer;
  if (xyz.buffer === storage || rgba.buffer === storage) {
    throw new TypeError('Planar inputs must use separate storage from the PointBuffer.');
  }
}

function markSourcePublication(state: StreamingLayerState, source: StreamingLayerSource): void {
  state.preparedPlanar = undefined;
  sourcePublications.delete(source);
}

function finishPlanarPublication(layer: HTMLElement, state: StreamingLayerState, source: PointBuffer): void {
  markSourcePublication(state, source);
  const count = source.count;
  state.publicationError = false;
  commitPackedSourceCount(state, count);
  state.sourceVersion = publishPackedSourceGeneration(source, source.version);
  changed(layer, state);
}

export const publishStreamingLayer: (
  layer: HTMLElement,
  options?: sources.ScenePublishOptions,
  planar?: PlanarPoints
) => void = layers.publish;

function lineProperty<Name extends 'topology' | 'widthUnit'>(
  name: Name,
  normalize: (value: unknown) => StreamingLayerState[Name]
) {
  return bindSceneAccessor<Name, StreamingLayerState[Name]>(
    layer => getLineState(layer)[name],
    (layer, value) => {
      const state = getLineState(layer);
      const previous = state[name];
      const next = normalize(value);
      if (Object.is(previous, next)) return;
      state[name] = next;
      if (name === 'topology') changed(layer, state);
      else notifyOwningScene(layer);
      layer.requestUpdate(name, previous);
    }
  );
}

export const lineTopology = lineProperty('topology', normalizeLineTopology);
export const lineWidthUnit = lineProperty('widthUnit', normalizeLineWidthUnit);

export const getStreamingLayerKind = states.select('kind');

function captureRenderData(layer: HTMLElement, mode: 'read' | 'take'): StreamingLayerRenderData {
  const state = states.require(layer);
  const countValid = lineCountIsValidForState(state);
  // Keep pending uploads until the layer can render the accepted snapshot.
  const data = state.buffer.toRenderData({
    consumeUploadRanges: mode === 'take' && countValid && !state.publicationError
  });
  if (mode === 'take') diagnose(layer, state);
  const ready = !state.publicationError && countValid && data.ready;
  const passes = getStreamPasses(state, data, ready);
  return {
    ...data,
    count: ready ? data.count : 0,
    depthBias: state.depthBias,
    issues: new Set(data.issues),
    kind: state.kind,
    opaque: passes.opaque,
    pickable: state.pickable,
    ready,
    topology: state.topology,
    transparent: passes.transparent,
    widthUnit: state.widthUnit
  };
}

type StreamPasses = Pick<VertexStreamRenderData, 'opaque' | 'transparent'>;

function getStreamPasses(state: StreamingLayerState, data: VertexStreamRenderData, ready: boolean): StreamPasses {
  if (!ready) return { opaque: false, transparent: false };
  if (state.kind !== 'line') return data;
  const segments = lineSegmentCount(data.count, state.topology);
  const count = segments === 0 ? 0 : lineSegmentStart(segments - 1, state.topology) + 1;
  const evenOnly = state.topology === 'segments';
  return {
    opaque: state.buffer.hasOpacity(count, evenOnly),
    transparent: state.buffer.hasTransparency(count, evenOnly)
  };
}

function updateDataDiagnostics(layer: HTMLElement, state: StreamingLayerState): void {
  reportError(
    layer,
    'triangles-count',
    state.buffer.hasCountIssue() && 'Triangle vertex count must be divisible by three.'
  );
  reportError(
    layer,
    'lines-count',
    !lineCountIsValidForState(state) &&
      'Loop lines need at least three vertices, and segment lines need complete vertex pairs.'
  );
}

function lineCountIsValidForState(state: StreamingLayerState, count?: number): boolean {
  return state.kind !== 'line' || lineCountIsValid(count ?? state.buffer.effectiveCount, state.topology);
}

function getLineState(layer: HTMLElement): StreamingLayerState {
  const state = states.require(layer);
  if (state.kind !== 'line') throw new TypeError('Element is not a streamed line layer.');
  return state;
}

function assertMatchingSource(kind: StreamingLayerKind, source: StreamingLayerSource | null): void {
  if (source === null) return;
  if (!isPackedRecordSource(source)) {
    throw new TypeError('A streamed vertex source must be a matching record buffer, typed source, or null.');
  }
  const expectedKind = RECORD_KINDS[kind];
  if (getPackedRecordKind(source) !== expectedKind) {
    throw new TypeError(`The ${kind} layer requires a ${expectedKind} record buffer.`);
  }
}
