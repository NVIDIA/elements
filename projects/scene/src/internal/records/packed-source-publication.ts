// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { notifyOwningScene } from '../composition/scene/notifications.js';
import { reportError } from '../diagnostics/reporter.service.js';
import { publishSceneFeatureIds } from '../interaction/feature-ids.js';
import { Registration } from '../structures/registration.js';
import type * as sources from './packed-record-source.js';
import { getPackedRecordState, resolvePublishOptions } from './packed-record-source.js';
import type { RecordStorage } from './storage.js';

export interface PackedSourcePublication extends sources.ResolvedRecordPublication {
  readonly bytes: Uint8Array;
}

export const EMPTY_PUBLICATION = { source: null, publicationError: false, sourceVersion: -1 };

/** Per-consumer state for a captured packed source. */
export interface PackedPublicationState {
  source: sources.AnyPackedRecordSource | null;
  sourceVersion: number;
  publicationError: boolean;
  readonly buffer: Pick<
    RecordStorage,
    'capturePublication' | 'replaceSource' | 'getIssues' | 'setSourceCount' | 'sourceCount'
  >;
}

interface ResolvedPackedPublication extends PackedSourcePublication {
  readonly sourceVersion: number;
  readonly visualChanged: boolean;
}

interface PackedLayerOptions<State extends PackedPublicationState, CaptureInput> {
  kind: 'streaming' | 'label' | 'marker';
  strideError: string;
  valueError: string;
  beforePublish?: (state: State, source: NonNullable<State['source']>) => void;
  capture?: (state: State, publication: PackedSourcePublication, input?: CaptureInput) => boolean;
  commitRanges?(
    state: State,
    source: NonNullable<State['source']>,
    ranges: readonly sources.RecordPublicationRange[]
  ): void;
  diagnose?: (layer: HTMLElement, state: State) => void;
}

/** Keep diagnostics, identity-only notifications and source generations in lockstep. */
export function packedLayers<State extends PackedPublicationState, CaptureInput = undefined>(
  options: PackedLayerOptions<State, CaptureInput>
) {
  const states = new Registration<HTMLElement, State>(`Element is not a registered ${options.kind} layer.`);
  const label = options.kind === 'streaming' ? 'vertex' : options.kind;
  const unavailableStateMessage = `Packed ${label} source state is unavailable.`;
  const capture: NonNullable<PackedLayerOptions<State, CaptureInput>['capture']> =
    options.capture ?? ((state, publication) => state.buffer.capturePublication(publication));
  function diagnose(layer: HTMLElement, state: State): void {
    const issues = state.buffer.getIssues();
    reportError(layer, 'layout-stride-mismatch', issues.has('layout-stride-mismatch') && options.strideError);
    reportError(
      layer,
      'layout-value-invalid',
      (issues.has('layout-value-invalid') || state.publicationError) && options.valueError
    );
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
      if (publication.ranges.length) options.commitRanges?.(state, source, publication.ranges);
      state.buffer.setSourceCount(publication.activeCount);
      publishPackedSourceGeneration(state, publication.sourceVersion);
    }
    diagnose(layer, state);
    const visual = state.publicationError ? !previousError : previousError || publication.visualChanged;
    notifyOwningScene(layer, visual ? 'render' : 'identity');
  }

  return { states, diagnose, changed, publish };
}

/** Resolves one packed source generation without committing layer-specific state. */
// eslint-disable-next-line max-params -- @hotpath Pass the current layer state without allocating a publication request wrapper.
function resolvePublication(
  state: PackedPublicationState,
  source: sources.AnyPackedRecordSource,
  requested: sources.SceneMarkerPublishOptions | undefined,
  unavailableStateMessage: string
): ResolvedPackedPublication {
  const { sourceCount } = state.buffer;
  const { activeCount, ranges: requestedRanges } = resolvePublishOptions({
    capacity: source.capacity,
    currentActiveCount: sourceCount,
    requested,
    source,
    sourceActiveCount: source.count
  });
  const sourceState = getPackedRecordState(source);
  if (!sourceState) throw new TypeError(unavailableStateMessage);
  const captureRanges =
    requested !== undefined || !sourceState.cacheable || sourceState.version !== state.sourceVersion;
  const ranges = captureRanges ? requestedRanges : [];
  return {
    activeCount,
    bytes: sourceState.bytes,
    ranges,
    sourceVersion: sourceState.version,
    visualChanged: sourceCount !== activeCount || ranges.length > 0
  };
}

/** Clear a rejected generation before installing the replacement. */
export function captureLayerSource<State extends PackedPublicationState>(
  state: State,
  source: State['source'],
  replaced?: (state: State) => void
): void {
  state.source = source;
  state.publicationError = false;
  const version = state.buffer.replaceSource(source);
  replaced?.(state);
  publishPackedSourceGeneration(state, version);
}

/** Publishes source identities and records the matching packed geometry version. */
export function publishPackedSourceGeneration(state: PackedPublicationState, sourceVersion: number): void {
  if (state.source) publishSceneFeatureIds(state.source);
  state.sourceVersion = sourceVersion;
}
