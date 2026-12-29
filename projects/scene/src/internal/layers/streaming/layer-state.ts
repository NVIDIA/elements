// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  lineCountIsValid,
  lineSegmentCount,
  lineSegmentStart,
  type LineTopology
} from '../../algorithms/line-topology.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import {
  LAYOUT_STRIDE_MISMATCH,
  LAYOUT_VALUE_INVALID,
  LINES_COUNT,
  TRIANGLES_COUNT
} from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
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
  type PackedPublicationState,
  publishPackedRecords,
  publishPackedSourceGeneration,
  reportRecordIssues
} from '../../records/packed-source-publication.js';
import { Registration } from '../../structures/registration.js';
import { lineRecordHasTransparency, lineRecordIsOpaque, lineRecordIsValid, type LineWidthUnit } from '../lines/data.js';
import type { PointBuffer } from '../points/buffer.js';
import { replacePreparedVertexSource } from '../sources/prepared-record-source.js';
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

export interface StreamingLayerRenderData extends VertexStreamRenderData {
  readonly kind: StreamingLayerKind;
  readonly depthBias: boolean;
  readonly pickable: boolean;
  readonly topology: LineTopology;
  readonly widthUnit: LineWidthUnit;
}

interface StreamingLayerState extends PackedPublicationState {
  buffer: VertexStreamBuffer;
  readonly kind: StreamingLayerKind;
  readonly depthBias: boolean;
  readonly pickable: boolean;
  preparedPlanar?: PreparedPlanarState;
  topology: LineTopology;
  widthUnit: LineWidthUnit;
  source: StreamingLayerSource | null;
}

interface PreparedPlanarState {
  readonly flags: number;
  readonly layerVersion: number;
  readonly publication: object;
  readonly source: PointBuffer;
  readonly sourceVersion: number;
  readonly token: object;
}

export interface PreparedPlanarPublication {
  publish(): boolean;
  cancel(): void;
}

export type StreamingLayerSource = sources.AnyPackedRecordSource;

const states = new Registration<HTMLElement, StreamingLayerState>('Element is not a registered streaming layer.');
// Planar publication bypasses producer versions. Track publication across all consumers of the source.
const sourcePublications = new WeakMap<StreamingLayerSource, object>();
const RECORD_KINDS: Readonly<Record<StreamingLayerKind, sources.PackedRecordKind>> = {
  line: 'line-vertex',
  point: 'point',
  triangle: 'triangle-vertex'
};

export function registerStreamingLayer(layer: HTMLElement, options: StreamingLayerOptions): void {
  states.set(layer, {
    buffer: createVertexStreamBuffer(options),
    depthBias: options.depthBias ?? false,
    kind: options.kind,
    pickable: options.pickable ?? true,
    source: null,
    publicationError: false,
    sourceCount: 0,
    sourceVersion: -1,
    topology: options.topology ?? 'strip',
    widthUnit: options.widthUnit ?? 'world'
  });
}

export function getStreamingLayerSource(layer: HTMLElement): StreamingLayerSource | null {
  return states.require(layer).source;
}

export function setStreamingLayerSource(layer: HTMLElement, source: StreamingLayerSource | null): void {
  const state = states.require(layer);
  assertMatchingSource(state.kind, source);
  state.preparedPlanar = undefined;
  state.source = source;
  state.publicationError = false;
  state.sourceCount = source?.count ?? 0;
  replacePreparedVertexSource(state.buffer, source);
  state.sourceVersion = publishPackedSourceGeneration(source);
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function getStreamingLayerCount(layer: HTMLElement): number | undefined {
  return states.require(layer).buffer.count;
}

export function setStreamingLayerCount(layer: HTMLElement, count: number | undefined): void {
  const state = states.require(layer);
  state.buffer.setCount(count);
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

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
  const token = {};
  state.preparedPlanar = {
    flags,
    layerVersion: state.buffer.getVersion(),
    publication: getSourcePublication(source),
    source,
    sourceVersion: source.version,
    token
  };
  return createPlanarPublicationHandle(new WeakRef(layer), token);
}

function getSourcePublication(source: StreamingLayerSource): object {
  const publication = sourcePublications.get(source);
  if (publication) return publication;
  const created = {};
  sourcePublications.set(source, created);
  return created;
}

function createPlanarPublicationHandle(target: WeakRef<HTMLElement>, token: object): PreparedPlanarPublication {
  return {
    publish() {
      const element = target.deref();
      return element !== undefined && publishPreparedPlanarPoints(element, token);
    },
    cancel() {
      const element = target.deref();
      if (!element) return;
      const state = states.require(element);
      if (state.preparedPlanar?.token === token) state.preparedPlanar = undefined;
    }
  };
}

function publishPreparedPlanarPoints(layer: HTMLElement, token: object): boolean {
  const state = states.require(layer);
  const { preparedPlanar } = state;
  if (preparedPlanar?.token !== token) return false;
  state.preparedPlanar = undefined;
  if (!matchesPlanarPreparation(state, preparedPlanar)) return false;
  const { source } = preparedPlanar;
  const accepted = source[DEFER_PACKED_RECORDS](() =>
    state.buffer.publishPreparedPlanes(preparedPlanar.flags, source.count)
  );
  if (accepted) finishPlanarPublication(layer, state, source);
  return accepted;
}

function matchesPlanarPreparation(state: StreamingLayerState, prepared: PreparedPlanarState): boolean {
  const { source } = prepared;
  return (
    state.source === source &&
    source[CAN_DEFER_PACKED_RECORDS] &&
    source.version === prepared.sourceVersion &&
    sourcePublications.get(source) === prepared.publication &&
    state.buffer.getVersion() === prepared.layerVersion
  );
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
  state.sourceCount = count;
  state.buffer.setSourceCount(count);
  state.sourceVersion = publishPackedSourceGeneration(source, source.version);
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function publishStreamingLayer(
  layer: HTMLElement,
  options?: sources.ScenePublishOptions,
  planar?: PlanarPoints
): void {
  const state = states.require(layer);
  const source = state.source;
  if (source === null) return;
  markSourcePublication(state, source);
  const visualChanged = publishPackedRecords(state, source, {
    requested: options,
    unavailableStateMessage: 'Packed vertex source state is unavailable.',
    capture: (bytes, publication) => {
      const { activeCount } = publication.resolved;
      if (planar) return state.buffer.capturePlanar(bytes, planar, activeCount);
      if (state.kind === 'line' && !lineCountIsValid(activeCount, state.topology)) return false;
      return state.buffer.capturePublication(bytes, publication);
    }
  });
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer, visualChanged ? 'render' : 'identity');
}

export function getStreamingLineTopology(layer: HTMLElement): LineTopology {
  return getLineState(layer).topology;
}

export function setStreamingLineTopology(layer: HTMLElement, topology: LineTopology): void {
  const state = getLineState(layer);
  state.topology = topology;
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function getStreamingLineWidthUnit(layer: HTMLElement): LineWidthUnit {
  return getLineState(layer).widthUnit;
}

export function setStreamingLineWidthUnit(layer: HTMLElement, widthUnit: LineWidthUnit): void {
  const state = getLineState(layer);
  state.widthUnit = widthUnit;
  notifyOwningScene(layer);
}

export function getStreamingLayerKind(layer: HTMLElement): StreamingLayerKind {
  return states.require(layer).kind;
}

export function takeStreamingLayerRenderData(layer: HTMLElement): StreamingLayerRenderData {
  return createStreamingLayerRenderData(layer, { consumeUploadRanges: true });
}

/** Reads the published capture without consuming pending GPU uploads. */
export function getStreamingLayerRenderData(layer: HTMLElement): StreamingLayerRenderData {
  return createStreamingLayerRenderData(layer, { consumeUploadRanges: false });
}

function createStreamingLayerRenderData(
  layer: HTMLElement,
  options: { readonly consumeUploadRanges: boolean }
): StreamingLayerRenderData {
  const state = states.require(layer);
  const countValid = lineCountIsValidForState(state);
  // Keep pending uploads until the layer can render the accepted snapshot.
  const data = state.buffer.toRenderData({
    consumeUploadRanges: options.consumeUploadRanges && countValid && !state.publicationError
  });
  if (options.consumeUploadRanges) updateDataDiagnostics(layer, state);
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

function createVertexStreamBuffer(options: StreamingLayerOptions): VertexStreamBuffer {
  const bufferOptions = { requireCountMultipleOf: options.countDivisor };
  if (options.kind !== 'line' || options.layout !== LINE_VERTEX) {
    return new VertexStreamBuffer(options.layout, bufferOptions);
  }
  return new VertexStreamBuffer(options.layout, {
    ...bufferOptions,
    opaqueRecord: lineRecordIsOpaque,
    transparentRecord: lineRecordHasTransparency,
    validateRecord: lineRecordIsValid
  });
}

function getStreamPasses(state: StreamingLayerState, data: VertexStreamRenderData, ready: boolean): StreamPasses {
  if (!ready) return { opaque: false, transparent: false };
  if (state.kind !== 'line') return { opaque: data.opaque, transparent: data.transparent };
  const segments = lineSegmentCount(data.count, state.topology);
  const count = segments === 0 ? 0 : lineSegmentStart(segments - 1, state.topology) + 1;
  const evenOnly = state.topology === 'segments';
  return {
    opaque: state.buffer.hasOpacity(count, evenOnly),
    transparent: state.buffer.hasTransparency(count, evenOnly)
  };
}

export function isStreamingLayerRegistered(layer: HTMLElement): boolean {
  return states.has(layer);
}

function updateDataDiagnostics(layer: HTMLElement, state: StreamingLayerState): void {
  reportRecordIssues(layer, state, {
    [LAYOUT_STRIDE_MISMATCH]: 'Streamed vertex bytes must align to the layout stride.',
    [LAYOUT_VALUE_INVALID]: 'Streamed vertex fields contain invalid values.'
  });
  diagnosticReporterService.update(layer, TRIANGLES_COUNT, {
    active: state.buffer.hasCountIssue(),
    message: 'Triangle vertex count must be divisible by three.'
  });
  diagnosticReporterService.update(layer, LINES_COUNT, {
    active: !lineCountIsValidForState(state),
    message: 'Loop lines need at least three vertices, and segment lines need complete vertex pairs.'
  });
}

function lineCountIsValidForState(state: StreamingLayerState): boolean {
  return state.kind !== 'line' || lineCountIsValid(state.buffer.effectiveCount, state.topology);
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
