// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Scene } from '@nvidia-elements/scene/scene';

import { summarizeSamples } from '@internals/testing/performance';
import { type ProfileDefinition, type WorkloadProfile, streamingOperations } from './profiles.js';

type StreamingKind = (typeof streamingOperations)[keyof typeof streamingOperations];
type MatrixOperation = Extract<ProfileDefinition, { category: 'matrix' }>['operations'][number];
const streamingKinds: Readonly<Record<string, StreamingKind>> = streamingOperations;

type MeasurementOptions = {
  scene: Scene;
  profile: WorkloadProfile;
  category: ProfileDefinition['category'];
  initialization: { readyMs: number; workloadPreparationMs: number };
  expectedDynamicBytesPerSecond: number | null;
};

export type WorkloadMeasurements = ReturnType<typeof createMeasurements>;

export function createMeasurements({
  scene,
  profile,
  category,
  initialization,
  expectedDynamicBytesPerSecond
}: MeasurementOptions) {
  let collecting = false;
  let measurementStart = 0;
  let lastFrame: number | undefined;
  let rejectedPickCount = 0;
  const pendingUpdates: { kind: Exclude<StreamingKind, 'pick'>; start: number }[] = [];
  const frameIntervals: number[] = [];
  const pointUpdateLatencySamples: number[] = [];
  const markerPublishLatencySamples: number[] = [];
  const pickLatencySamples: number[] = [];
  let profileOperationLatency: Record<string, number[]> = {};
  const profileOperationPendingFrames: { name: MatrixOperation; start: number }[] = [];
  let profileOperationCounts: Record<string, number> = {};
  const pendingPicks = new Set<Promise<void>>();
  const longTasks: { duration: number; startTime: number }[] = [];
  const updateCounts = { marker: 0, pick: 0, point: 0 };
  const longTaskObserver =
    typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('longtask')
      ? new PerformanceObserver(list => {
          if (!collecting) return;
          for (const entry of list.getEntries())
            longTasks.push({ duration: entry.duration, startTime: entry.startTime });
        })
      : undefined;
  longTaskObserver?.observe({ entryTypes: ['longtask'] });

  return {
    noteFrame,
    noteUpdate,
    noteProfileOperation,
    requestPick,
    startMeasurement,
    stopMeasurement,
    report,
    waitForPicks,
    disconnect
  };

  function noteFrame(now: number) {
    const observedAt = performance.now();
    if (collecting) {
      if (lastFrame !== undefined) frameIntervals.push(now - lastFrame);
      lastFrame = now;
      for (const pending of pendingUpdates) {
        if (pending.kind === 'point') pointUpdateLatencySamples.push(observedAt - pending.start);
        else markerPublishLatencySamples.push(observedAt - pending.start);
      }
      pendingUpdates.length = 0;
      for (const pending of profileOperationPendingFrames) {
        (profileOperationLatency[pending.name] ??= []).push(observedAt - pending.start);
      }
      profileOperationPendingFrames.length = 0;
    }
  }

  function noteUpdate(kind: Exclude<StreamingKind, 'pick'>) {
    if (!collecting) return;
    pendingUpdates.push({ kind, start: performance.now() });
    updateCounts[kind] += 1;
  }

  function noteProfileOperation(name: MatrixOperation) {
    if (!collecting) return;
    profileOperationPendingFrames.push({ name, start: performance.now() });
    profileOperationCounts[name] = (profileOperationCounts[name] ?? 0) + 1;
  }

  function requestPick(operationName?: MatrixOperation) {
    const rect = scene.getBoundingClientRect();
    const sequence = updateCounts.pick;
    const clientX = rect.left + ((sequence * 97 + 211) % Math.max(1, rect.width));
    const clientY = rect.top + ((sequence * 53 + 107) % Math.max(1, rect.height));
    const start = performance.now();
    const measured = collecting;
    if (operationName) noteProfileOperation(operationName);
    const pick = scene
      .pick(clientX, clientY)
      .then(() => {
        if (measured) pickLatencySamples.push(performance.now() - start);
      })
      .catch(() => {
        if (measured) rejectedPickCount += 1;
      })
      .finally(() => pendingPicks.delete(pick));
    pendingPicks.add(pick);
    if (collecting) updateCounts.pick += 1;
    return pick;
  }

  function startMeasurement() {
    frameIntervals.length = 0;
    pointUpdateLatencySamples.length = 0;
    markerPublishLatencySamples.length = 0;
    pickLatencySamples.length = 0;
    pendingUpdates.length = 0;
    profileOperationPendingFrames.length = 0;
    profileOperationCounts = {};
    profileOperationLatency = {};
    longTasks.length = 0;
    updateCounts.marker = 0;
    updateCounts.pick = 0;
    updateCounts.point = 0;
    rejectedPickCount = 0;
    measurementStart = performance.now();
    lastFrame = undefined;
    collecting = true;
  }

  async function stopMeasurement() {
    collecting = false;
    await waitForPicks();
    return report();
  }

  function report() {
    const elapsedMs = measurementStart === 0 ? 0 : performance.now() - measurementStart;
    const markerPublishLatency = summarize(markerPublishLatencySamples);
    const pointUpdateLatency = summarize(pointUpdateLatencySamples);
    const pickLatency = summarize(pickLatencySamples);
    const streamLatency = { point: pointUpdateLatency, marker: markerPublishLatency, pick: pickLatency };
    return {
      elapsedMs,
      expectedDynamicBytesPerSecond,
      frameIntervals: summarize(frameIntervals, profile.name === 'required' ? 33.3 : 66.7),
      initialization: { ...initialization },
      longTasks: {
        available: longTaskObserver !== undefined,
        count: longTasks.length,
        maxMs: Math.max(0, ...longTasks.map(task => task.duration)),
        totalMs: longTasks.reduce((total, task) => total + task.duration, 0)
      },
      markerPublishLatency,
      pickLatency,
      profileOperations: Object.fromEntries(
        profile.operations.map(name => {
          const kind = category === 'streaming' ? streamingKinds[name] : undefined;
          if (kind) {
            return [name, { count: updateCounts[kind], latency: streamLatency[kind] }];
          }
          return [
            name,
            { count: profileOperationCounts[name] ?? 0, latency: summarize(profileOperationLatency[name] ?? []) }
          ];
        })
      ),
      profileOperationEvidence: profileMeasurementEvidence(profile),
      rejectedPickCount,
      pointUpdateLatency,
      updateCounts: { ...updateCounts }
    };
  }

  function waitForPicks() {
    return Promise.allSettled([...pendingPicks]);
  }

  function disconnect() {
    collecting = false;
    longTaskObserver?.disconnect();
  }
}

function profileMeasurementEvidence(profile: WorkloadProfile) {
  if (profile.mode === 'partitioned-storage') {
    return {
      partitionAllocation: 'unavailable: clean timing does not install the observer or expose device limits',
      partitionBoundaryUpdate: 'unavailable: no observed multi-partition allocation was established'
    };
  }
  if (profile.mode === 'labels-10k') {
    return {
      numericUpload: '10,000 packed label records published at 30 Hz',
      textUpload: 'one same-length label edit is published every 15 operations'
    };
  }
  return {};
}

function summarize(values: readonly number[], longFrameThreshold?: number) {
  const { count, p50, p95, p99 } = summarizeSamples(values);
  const missed = longFrameThreshold === undefined ? 0 : values.filter(value => value > longFrameThreshold).length;
  return {
    available: count > 0,
    count,
    missed,
    missedPercent: count === 0 ? 0 : (missed / count) * 100,
    p50,
    p95,
    p99
  };
}
