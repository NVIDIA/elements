// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../composition/scene/notifications.js';
import { reportError } from '../diagnostics/reporter.service.js';
import { publishSceneFeatureIds } from '../interaction/feature-ids.js';
import { Registration } from '../structures/registration.js';
import type * as sources from './packed-record-source.js';
import { getPackedRecordState, resolvePublishOptions } from './packed-record-source.js';

export interface PackedSourcePublication {
  readonly geometryChanged: boolean;
  readonly resolved: ReturnType<typeof resolvePublishOptions>;
  readonly sourceVersion: number;
  readonly visualChanged: boolean;
}

export const EMPTY_PUBLICATION = { source: null, publicationError: false, sourceCount: 0, sourceVersion: -1 };

/** Per-consumer state for a captured packed source. */
export interface PackedPublicationState {
  source: sources.AnyPackedRecordSource | null;
  sourceCount: number;
  sourceVersion: number;
  publicationError: boolean;
  readonly buffer: {
    capturePublication(bytes: Uint8Array, publication: PackedSourcePublication): boolean;
    getIssues(): ReadonlySet<string>;
    setSourceCount(count: number): void;
  };
}

interface ResolvedPackedPublication extends PackedSourcePublication {
  readonly bytes: Uint8Array;
}

interface PackedLayerOptions<State extends PackedPublicationState, CaptureInput> {
  kind: 'streaming' | 'label' | 'marker';
  strideError: string;
  valueError: string;
  beforePublish?: (state: State, source: NonNullable<State['source']>) => void;
  capture?: (state: State, publication: ResolvedPackedPublication, input?: CaptureInput) => boolean;
  commitRanges?(
    state: State,
    source: NonNullable<State['source']>,
    ranges: readonly sources.RecordPublicationRange[]
  ): void;
  diagnose?: (layer: HTMLElement, state: State) => void;
  published?: (state: State) => void;
}

/** Keep diagnostics, identity-only notifications and source generations in lockstep. */
export function packedLayers<State extends PackedPublicationState, CaptureInput = undefined>(
  options: PackedLayerOptions<State, CaptureInput>
) {
  const states = new Registration<HTMLElement, State>(`Element is not a registered ${options.kind} layer.`);
  const label = options.kind === 'streaming' ? 'vertex' : options.kind;
  const unavailableStateMessage = `Packed ${label} source state is unavailable.`;
  const capture: NonNullable<PackedLayerOptions<State, CaptureInput>['capture']> =
    options.capture ?? ((state, publication) => state.buffer.capturePublication(publication.bytes, publication));
  function diagnose(layer: HTMLElement, state: State): void {
    diagnosePublication(layer, state, options);
    options.diagnose?.(layer, state);
  }
  function changed(layer: HTMLElement, state: State): void {
    diagnose(layer, state);
    notifyOwningScene(layer);
  }
  function publish(layer: HTMLElement, requested?: sources.SceneMarkerPublishOptions, input?: CaptureInput): void {
    const state = states.require(layer);
    const source: State['source'] = state.source;
    if (!source) return;
    options.beforePublish?.(state, source);
    const previousError = state.publicationError;
    const publication = resolvePublication(state, source, requested, unavailableStateMessage);
    state.publicationError = !capture(state, publication, input);
    if (!state.publicationError) {
      if (publication.geometryChanged) options.commitRanges?.(state, source, publication.resolved.ranges);
      commitPackedSourceCount(state, publication.resolved.activeCount);
      state.sourceVersion = publishPackedSourceGeneration(source, publication.sourceVersion);
    }
    diagnose(layer, state);
    options.published?.(state);
    const visual = state.publicationError ? !previousError : previousError || publication.visualChanged;
    notifyOwningScene(layer, visual ? 'render' : 'identity');
  }

  return { states, diagnose, changed, publish };
}

function diagnosePublication(
  layer: HTMLElement,
  state: PackedPublicationState,
  messages: { strideError: string; valueError: string }
): void {
  const issues = state.buffer.getIssues();
  reportError(layer, 'layout-stride-mismatch', issues.has('layout-stride-mismatch') && messages.strideError);
  reportError(
    layer,
    'layout-value-invalid',
    (issues.has('layout-value-invalid') || state.publicationError) && messages.valueError
  );
}

/** Updates the active prefix after the layer accepts the captured records. */
export function commitPackedSourceCount(state: PackedPublicationState, count: number): void {
  state.sourceCount = count;
  state.buffer.setSourceCount(count);
}

/** Resolves one packed source generation without committing layer-specific state. */
// eslint-disable-next-line max-params -- @hotpath Pass the current layer state without allocating a publication request wrapper.
function resolvePublication(
  state: PackedPublicationState,
  source: sources.AnyPackedRecordSource,
  requested: sources.SceneMarkerPublishOptions | undefined,
  unavailableStateMessage: string
): ResolvedPackedPublication {
  const { sourceCount, sourceVersion } = state;
  const resolved = resolvePublishOptions({
    capacity: source.capacity,
    currentActiveCount: sourceCount,
    requested,
    source,
    sourceActiveCount: source.count
  });
  const sourceState = getPackedRecordState(source);
  if (!sourceState) throw new TypeError(unavailableStateMessage);
  const geometryChanged = requested !== undefined || !sourceState.cacheable || sourceState.version !== sourceVersion;
  return {
    bytes: sourceState.bytes,
    geometryChanged,
    resolved,
    sourceVersion: sourceState.version,
    visualChanged: sourceCount !== resolved.activeCount || (geometryChanged && resolved.ranges.length > 0)
  };
}

/** Adapts a layout-specific record check to a contiguous record interval. */
export function createRecordRangeValidator(stride: number, recordIsValid: (view: DataView, offset: number) => boolean) {
  return (records: DataView, start: number, end: number): boolean => {
    for (let index = start; index < end; index += 1) {
      if (!recordIsValid(records, index * stride)) return false;
    }
    return true;
  };
}

/** Publishes source identities and returns the matching packed geometry version. */
export function publishPackedSourceGeneration(
  source: sources.AnyPackedRecordSource | null,
  sourceVersion?: number
): number {
  if (source === null) return -1;
  publishSceneFeatureIds(source);
  return sourceVersion ?? getPackedRecordState(source)?.version ?? -1;
}
