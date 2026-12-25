// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { summarizeSamples } from '@internals/testing/performance';
import { streamingOperations } from './profiles.ts';

export function createMeasurements({ scene, profile, category, initialization, expectedDynamicBytesPerSecond }) {
  let collecting = false;
  let measurementStart = 0;
  let lastFrame;
  let rejectedPickCount = 0;
  const pendingUpdates = [];
  const frameIntervals = [];
  const pointUpdateLatencySamples = [];
  const markerPublishLatencySamples = [];
  const pickLatencySamples = [];
  const profileOperationLatency = {};
  const profileOperationPendingFrames = [];
  const profileOperationCounts = {};
  const pendingPicks = new Set();
  const longTasks = [];
  const updateCounts = { marker: 0, pick: 0, point: 0 };
  const longTaskObserver = globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')
    ? new PerformanceObserver(list => {
        if (!collecting) return;
        for (const entry of list.getEntries()) longTasks.push({ duration: entry.duration, startTime: entry.startTime });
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

  function noteFrame(now) {
    const observedAt = performance.now();
    if (collecting) {
      if (lastFrame !== undefined) frameIntervals.push(now - lastFrame);
      lastFrame = now;
      while (pendingUpdates.length > 0) {
        const pending = pendingUpdates.shift();
        if (pending.kind === 'point') pointUpdateLatencySamples.push(observedAt - pending.start);
        else markerPublishLatencySamples.push(observedAt - pending.start);
      }
      while (profileOperationPendingFrames.length > 0) {
        const pending = profileOperationPendingFrames.shift();
        (profileOperationLatency[pending.name] ??= []).push(observedAt - pending.start);
      }
    }
  }

  function noteUpdate(kind) {
    if (!collecting) return;
    pendingUpdates.push({ kind, start: performance.now() });
    updateCounts[kind] += 1;
  }

  function noteProfileOperation(name) {
    if (!collecting) return;
    profileOperationPendingFrames.push({ name, start: performance.now() });
    profileOperationCounts[name] = (profileOperationCounts[name] ?? 0) + 1;
  }

  function requestPick(operationName) {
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
    for (const name of Object.keys(profileOperationCounts)) delete profileOperationCounts[name];
    for (const name of Object.keys(profileOperationLatency)) delete profileOperationLatency[name];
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
          if (category === 'streaming') {
            const kind = streamingOperations[name];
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

function profileMeasurementEvidence(profile) {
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

function summarize(values, longFrameThreshold) {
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
