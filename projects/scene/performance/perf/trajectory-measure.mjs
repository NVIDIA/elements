// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getWebGPUWrites, summarizeWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import { summarizeTimes } from './score.mjs';

const warmup = 8;
const updates = 60;
const geometryUsage = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | 0x10;
export const trajectoryProfiles = [1_000, 10_000].flatMap(vertices =>
  ['append', 'edit', 'replace'].map(operation => ({ vertices, operation }))
);

export async function measureTrajectories(session, observed) {
  const refreshHz = await session.call('readRefreshRate');
  const samples = [];
  for (const profile of trajectoryProfiles) {
    const { stride, capacity } = await session.call('prepare', profile, warmup, updates);
    await session.call('sample', warmup);
    if (observed) await session.resetObserver();
    const edits = await session.call('sample', observed ? 1 : updates);
    const sample = { ...profile, stride, capacity, edits };
    if (observed) sample.traffic = collectTraffic(await session.snapshotObserver());
    await session.call('checkOutput');
    samples.push(sample);
  }
  if (session.errors.length > 0) throw new Error(session.errors.join('\n'));
  return { refreshHz, samples };
}

function collectTraffic(snapshot) {
  return {
    writes: getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage),
    allocations: snapshot.buffers.filter(
      buffer => buffer.epoch === snapshot.epoch && Boolean(buffer.usage & geometryUsage)
    ),
    submissions: snapshot.submits.length
  };
}

export function summarizeTrajectoryObservation(sample) {
  const { stride, edits, traffic } = sample;
  const { writes, submissions, allocations } = traffic;
  if (edits.length !== 1 || submissions !== 1) throw new Error('The observation must submit exactly one update.');
  const [{ start, count, previousCount, activeCount }] = edits;
  const buffers = new Set(writes.map(write => write.bufferId));
  if (buffers.size !== 1 || buffers.has(null)) throw new Error('Expected a write to one trajectory storage buffer.');
  let covered = start * stride;
  for (const { offset, size } of writes.toSorted((left, right) => left.offset - right.offset)) {
    if (offset <= covered) covered = Math.max(covered, offset + size);
  }
  if (covered < (start + count) * stride) throw new Error('The upload omitted edited trajectory vertices.');
  return {
    ...summarizeWebGPUWrites(writes),
    geometryAllocations: allocations.length,
    geometryAllocationBytes: allocations.reduce((total, buffer) => total + buffer.size, 0),
    previousCount,
    activeCount
  };
}

function summarizeRun(sample, observation, profile) {
  const { vertices, operation } = profile;
  const append = operation === 'append';
  const count = { append: 1, edit: 8, replace: vertices }[operation];
  const start = { edit: vertices - 9, replace: 0 }[operation];
  const validEdit = (edit, index) => {
    const previousCount = vertices + (append ? index : 0);
    return (
      edit.previousCount === previousCount &&
      edit.activeCount === previousCount + Number(append) &&
      edit.start === (append ? previousCount : start) &&
      edit.count === count
    );
  };
  if (sample.edits.length !== updates || !sample.edits.every(validEdit) || !observation.edits.every(validEdit)) {
    throw new Error(`Unexpected active counts or changed vertices for ${vertices} vertices during ${operation}.`);
  }
  return {
    preparation: summarizeTimes(sample.edits.map(edit => edit.prepMs)),
    publication: summarizeTimes(sample.edits.map(edit => edit.publicationMs)),
    traffic: summarizeTrajectoryObservation(observation)
  };
}

export function summarizeTrajectoryPairs(rows) {
  const rounds = Map.groupBy(rows, row => row.round);
  return trajectoryProfiles.map((profile, index) => ({
    ...profile,
    pairs: [...rounds].map(([round, pair]) => {
      const summarizeSide = side => {
        const row = pair.find(row => row.side === side);
        return summarizeRun(row.samples[index], row.observed[index], profile);
      };
      return { round, baseline: summarizeSide('baseline'), candidate: summarizeSide('candidate') };
    })
  }));
}

function formatTiming({ vertices, operation, pairs }) {
  const p95 = (side, phase) => summarizeTimes(pairs.map(pair => pair[side][phase].p95)).p50.toFixed(3);
  const delta = summarizeTimes(pairs.map(pair => pair.candidate.publication.p95 - pair.baseline.publication.p95));
  return `| ${vertices} | ${operation} | ${p95('baseline', 'preparation')} | ${p95('candidate', 'preparation')} | ${p95('baseline', 'publication')} | ${p95('candidate', 'publication')} | ${delta.p50.toFixed(3)} |`;
}

function formatTraffic({ vertices, operation, pairs }) {
  return pairs.flatMap(pair =>
    ['baseline', 'candidate'].map(side => {
      const { count, bytes, geometryAllocations, geometryAllocationBytes, previousCount, activeCount } =
        pair[side].traffic;
      return `| ${pair.round} | ${side} | ${vertices} | ${operation} | ${previousCount} → ${activeCount} | ${count} | ${bytes} | ${geometryAllocations} | ${geometryAllocationBytes} |`;
    })
  );
}

export function formatTrajectories(report) {
  if (report.error) return `# Scene trajectory updates\n\nInvalid measurement\n\n${report.error}\n`;
  return [
    '# Scene trajectory updates',
    '',
    `Baseline \`${report.baseline.hash}\`, candidate \`${report.candidate.hash}\`.`,
    `Browser workload \`${report.harnessHash}\`.`,
    '',
    `Environment \`${JSON.stringify(report.environment)}\`.`,
    '',
    '## CPU preparation and publication',
    '',
    `Each strip starts timing with 1,000 or 10,000 active vertices on fixed-capacity storage. Each run warms up for ${warmup} updates and measures ${updates} more. Append grows the active prefix by one per update. Edit changes eight adjacent vertices. Replace writes the complete active path.`,
    'Preparation includes computing and packing coordinates and any change to the source count. Publication times the synchronous call to `SceneLines.publish()`. Each update reaches a color submission before the next starts. Picking checks both ends of each final edit and checks for stale geometry.',
    'The table reports medians of the three per-run p95 values and the median of candidate minus baseline publication p95 within each pair.',
    '',
    '| Starting vertices | Operation | Baseline prep p95 ms | Candidate prep p95 ms | Baseline publish p95 ms | Candidate publish p95 ms | Paired publish p95 delta ms |',
    '| ---: | --- | ---: | ---: | ---: | ---: | ---: |',
    ...report.summary.map(formatTiming),
    '',
    '## Separate WebGPU observation',
    '',
    'Each row observes the first update after warmup. Queue writes describe trajectory storage traffic. Geometry allocations count new storage, vertex, or index buffers. See `results.json` for individual timings, write ranges, and allocations.',
    '',
    '| Round | Build | Starting vertices | Operation | Active vertices | Storage writes | Storage bytes | Geometry allocations | Allocated bytes |',
    '| ---: | --- | ---: | --- | --- | ---: | ---: | ---: | ---: |',
    ...report.summary.flatMap(formatTraffic),
    ''
  ].join('\n');
}
