// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  LAYOUT_STRIDE_MISMATCH,
  LAYOUT_VALUE_INVALID,
  LINES_COUNT,
  TRIANGLES_COUNT
} from '../../diagnostics/errors.js';
import {
  CAN_DEFER_PACKED_RECORDS,
  DEFER_PACKED_RECORDS,
  PRESERVE_DEFERRED_RECORD_TAIL
} from '../../records/packed-record-buffer.js';
import type { PointBuffer } from '../points/buffer.js';
import type { LayoutDescriptor } from '../../records/layouts/define-layout.js';
import { LINE_VERTEX } from '../../records/layouts/built-ins.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { lineRecordHasTransparency, lineRecordIsOpaque, lineRecordIsValid, type LineWidthUnit } from '../lines/data.js';
import {
  lineCountIsValid,
  lineSegmentCount,
  lineSegmentStart,
  type LineTopology
} from '../../algorithms/line-topology.js';
import {
  VertexStreamBuffer,
  type PlanarPoints,
  type VertexStreamIssue,
  type VertexStreamRenderData
} from './vertex-stream.js';
import { notifyOwningScene } from '../../composition/scene/notifications.js';
import {
  getPackedRecordKind,
  isPackedRecordSource,
  type AnyPackedRecordSource,
  type PackedRecordKind,
  type ScenePublishOptions
} from '../../records/packed-record-source.js';
import { replacePreparedVertexSource } from '../sources/prepared-record-source.js';
import {
  publishPackedRecords,
  publishPackedSourceGeneration,
  type PackedPublicationState
} from '../../records/packed-source-publication.js';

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

export type StreamingLayerSource = AnyPackedRecordSource;

const states = new WeakMap<HTMLElement, StreamingLayerState>();
// Planar publication bypasses producer versions. Track publication across all consumers of the source.
const sourcePublications = new WeakMap<StreamingLayerSource, object>();
const RECORD_KINDS: Readonly<Record<StreamingLayerKind, PackedRecordKind>> = {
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
  return getState(layer).source;
}

export function setStreamingLayerSource(layer: HTMLElement, source: StreamingLayerSource | null): void {
  const state = getState(layer);
  assertMatchingSource(state.kind, source);
  state.preparedPlanar = undefined;
  state.source = source;
  state.publicationError = false;
  replaceStreamedBuffer(state, source);
  state.sourceVersion = publishPackedSourceGeneration(source);
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function getStreamingLayerCount(layer: HTMLElement): number | undefined {
  return getState(layer).buffer.count;
}

export function setStreamingLayerCount(layer: HTMLElement, count: number | undefined): void {
  const state = getState(layer);
  state.buffer.setCount(count);
  updateDataDiagnostics(layer, state);
  notifyOwningScene(layer);
}

export function publishPlanarPoints(layer: HTMLElement, source: PointBuffer, planar: PlanarPoints): void {
  const state = getState(layer);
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
  const state = getState(layer);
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
      const state = getState(element);
      if (state.preparedPlanar?.token === token) state.preparedPlanar = undefined;
    }
  };
}

function publishPreparedPlanarPoints(layer: HTMLElement, token: object): boolean {
  const state = getState(layer);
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

export function publishStreamingLayer(layer: HTMLElement, options?: ScenePublishOptions, planar?: PlanarPoints): void {
  const state = getState(layer);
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
  return getState(layer).kind;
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
  const state = getState(layer);
  const countValid = lineCountIsValidForState(state);
  // Keep pending uploads until the layer can render the accepted snapshot.
  const data = state.buffer.toRenderData({
    consumeUploadRanges: options.consumeUploadRanges && countValid && !state.publicationError
  });
  if (options.consumeUploadRanges) updateDataDiagnostics(layer, state);
  const issues = new Set<VertexStreamIssue>(data.issues);
  const ready = !state.publicationError && countValid && data.ready;
  const passes = getStreamPasses(state, data, ready);
  return {
    ...data,
    count: ready ? data.count : 0,
    depthBias: state.depthBias,
    issues,
    kind: state.kind,
    opaque: passes.opaque,
    pickable: state.pickable,
    ready,
    topology: state.topology,
    transparent: passes.transparent,
    widthUnit: state.widthUnit
  };
}

interface StreamPasses {
  readonly opaque: boolean;
  readonly transparent: boolean;
}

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
  const issues = state.buffer.getIssues();
  for (const code of [LAYOUT_STRIDE_MISMATCH, LAYOUT_VALUE_INVALID, TRIANGLES_COUNT] as const) {
    diagnosticReporterService.update({
      active: issues.has(code) || (code === LAYOUT_VALUE_INVALID && state.publicationError),
      code,
      element: layer,
      message:
        code === TRIANGLES_COUNT
          ? 'Triangle vertex count must be divisible by three.'
          : code === LAYOUT_STRIDE_MISMATCH
            ? 'Streamed vertex bytes must align to the layout stride.'
            : 'Streamed vertex fields contain invalid values.',
      severity: 'error'
    });
  }
  diagnosticReporterService.update({
    active: !lineCountIsValidForState(state),
    code: LINES_COUNT,
    element: layer,
    message: 'Loop lines need at least three vertices, and segment lines need complete vertex pairs.',
    severity: 'error'
  });
}

function lineCountIsValidForState(state: StreamingLayerState): boolean {
  return state.kind !== 'line' || lineCountIsValid(state.buffer.effectiveCount, state.topology);
}

function replaceStreamedBuffer(state: StreamingLayerState, source: StreamingLayerSource | null): void {
  if (source === null) {
    state.sourceCount = 0;
    state.buffer.replace(source);
    return;
  }
  state.sourceCount = source.count;
  replacePreparedVertexSource(state.buffer, source, source.count);
}

function getLineState(layer: HTMLElement): StreamingLayerState {
  const state = getState(layer);
  if (state.kind !== 'line') throw new TypeError('Element is not a streamed line layer.');
  return state;
}

function getState(layer: HTMLElement): StreamingLayerState {
  const state = states.get(layer);
  if (!state) {
    throw new TypeError('Element is not a registered streaming layer.');
  }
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
