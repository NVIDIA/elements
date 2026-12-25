// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { buildSides } from '@internals/testing/performance';
import { getWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import type { BuildSide } from '@internals/testing/performance';
import type { WebGPUObserverSnapshot } from '@internals/vite/webgpu';
import type { TrajectoryEdit, TrajectoryProfile } from '../fixtures/playback/trajectories.ts';
import type * as Fixture from '../fixtures/playback/trajectories.ts';
import { measureProfiles, pairProfiles, type ProfileRow, type ProfileSession } from './profile-measure.ts';
import { summarizeTimes } from './score.ts';

interface TrajectoryRun {
  edits: TrajectoryEdit[];
}

interface TrajectoryObservation {
  stride: number;
  edits: Pick<TrajectoryEdit, 'start' | 'count' | 'previousCount' | 'activeCount'>[];
  traffic?: {
    writes: { bufferId: number | null; offset: number; size: number }[];
    allocations: { size: number }[];
    submissions: number;
  };
}

const warmup = 8;
const updates = 60;
const geometryUsage = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | 0x10;
export const trajectoryProfiles: TrajectoryProfile[] = [1_000, 10_000].flatMap(vertices =>
  (['append', 'edit', 'replace'] as const).map(operation => ({ vertices, operation }))
);

export function measureTrajectories(session: ProfileSession<typeof Fixture>, observed: boolean) {
  return measureProfiles(session, trajectoryProfiles, {
    observed,
    readRefreshRate: () => session.call('readRefreshRate'),
    async prepare(profile) {
      const { stride, capacity } = await session.call('prepare', profile, warmup, updates);
      return {
        warmup: () => session.call('sample', warmup),
        sample: () => session.call('sample', observed ? 1 : updates),
        collect: (edits: TrajectoryEdit[]) => ({ ...profile, stride, capacity, edits }),
        traffic: collectTraffic,
        checkOutput: () => session.call('checkOutput')
      };
    }
  });
}

function collectTraffic(snapshot: WebGPUObserverSnapshot) {
  return {
    writes: getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage),
    allocations: snapshot.buffers.filter(
      buffer => buffer.epoch === snapshot.epoch && Boolean(buffer.usage & geometryUsage)
    ),
    submissions: snapshot.submits.length
  };
}

export function summarizeTrajectoryObservation(sample: TrajectoryObservation) {
  const { stride, edits, traffic } = sample;
  if (!traffic) throw new Error('The observed trajectory upload is missing.');
  const { writes, submissions, allocations } = traffic;
  const [edit] = edits;
  if (!edit || edits.length !== 1 || submissions !== 1)
    throw new Error('The observation must submit exactly one update.');
  const { start, count, previousCount, activeCount } = edit;
  const buffers = new Set(writes.map(write => write.bufferId));
  if (buffers.size !== 1 || buffers.has(null)) throw new Error('Expected a write to one trajectory storage buffer.');
  let covered = start * stride;
  for (const { offset, size } of writes.toSorted((left, right) => left.offset - right.offset)) {
    if (offset <= covered) covered = Math.max(covered, offset + size);
  }
  if (covered < (start + count) * stride) throw new Error('The upload omitted edited trajectory vertices.');
  return {
    count: writes.length,
    bytes: writes.reduce((total, write) => total + write.size, 0),
    geometryAllocations: allocations.length,
    geometryAllocationBytes: allocations.reduce((total, buffer) => total + buffer.size, 0),
    previousCount,
    activeCount
  };
}

export function validateTrajectoryEdits(
  edits: TrajectoryObservation['edits'],
  profile: TrajectoryProfile,
  observed: boolean
) {
  const { vertices, operation } = profile;
  const append = operation === 'append';
  const count = { append: 1, edit: 8, replace: vertices }[operation];
  const start = { append: vertices, edit: vertices - 9, replace: 0 }[operation];
  const validEdit = (edit: TrajectoryObservation['edits'][number], index: number) => {
    const previousCount = vertices + (append ? index : 0);
    return (
      edit.previousCount === previousCount &&
      edit.activeCount === previousCount + Number(append) &&
      edit.start === (append ? previousCount : start) &&
      edit.count === count
    );
  };
  if (edits.length !== (observed ? 1 : updates) || !edits.every(validEdit)) {
    throw new Error(`Unexpected active counts or changed vertices for ${vertices} vertices during ${operation}.`);
  }
}

function summarizeRun(
  sample: TrajectoryRun,
  observation: TrajectoryObservation,
  { profile }: { profile: TrajectoryProfile }
) {
  validateTrajectoryEdits(sample.edits, profile, false);
  validateTrajectoryEdits(observation.edits, profile, true);
  return {
    preparation: summarizeTimes(sample.edits.map(edit => edit.prepMs)),
    publication: summarizeTimes(sample.edits.map(edit => edit.publicationMs)),
    traffic: summarizeTrajectoryObservation(observation)
  };
}

export function summarizeTrajectoryPairs(rows: readonly ProfileRow<TrajectoryRun, TrajectoryObservation>[]) {
  return pairProfiles(rows, trajectoryProfiles, summarizeRun).map(({ profile, pairs }) => ({ ...profile, pairs }));
}

function formatTiming({ vertices, operation, pairs }: ReturnType<typeof summarizeTrajectoryPairs>[number]) {
  const p95 = (side: BuildSide, phase: 'preparation' | 'publication') =>
    summarizeTimes(pairs.map(pair => Number(pair[side][phase].p95))).p50?.toFixed(3) ?? '—';
  const delta = summarizeTimes(
    pairs.map(pair => Number(pair.candidate.publication.p95) - Number(pair.baseline.publication.p95))
  );
  return `| ${vertices} | ${operation} | ${p95('baseline', 'preparation')} | ${p95('candidate', 'preparation')} | ${p95('baseline', 'publication')} | ${p95('candidate', 'publication')} | ${delta.p50?.toFixed(3) ?? '—'} |`;
}

function formatTraffic({ vertices, operation, pairs }: ReturnType<typeof summarizeTrajectoryPairs>[number]) {
  return pairs.flatMap(pair =>
    buildSides.map(side => {
      const { count, bytes, geometryAllocations, geometryAllocationBytes, previousCount, activeCount } =
        pair[side].traffic;
      return `| ${pair.round} | ${side} | ${vertices} | ${operation} | ${previousCount} → ${activeCount} | ${count} | ${bytes} | ${geometryAllocations} | ${geometryAllocationBytes} |`;
    })
  );
}

export function formatTrajectories(report: {
  error?: string;
  baseline?: { hash?: string };
  candidate?: { hash?: string };
  harnessHash?: string;
  environment?: unknown;
  summary?: ReturnType<typeof summarizeTrajectoryPairs>;
}) {
  if (report.error) return `# Scene trajectory updates\n\nInvalid measurement\n\n${report.error}\n`;
  return [
    '# Scene trajectory updates',
    '',
    `Baseline \`${report.baseline?.hash}\`, candidate \`${report.candidate?.hash}\`.`,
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
    ...(report.summary?.map(formatTiming) ?? []),
    '',
    '## Separate WebGPU observation',
    '',
    'Each row observes the first update after warmup. Queue writes describe trajectory storage traffic. Geometry allocations count new storage, vertex, or index buffers. See `results.json` for individual timings, write ranges, and allocations.',
    '',
    '| Round | Build | Starting vertices | Operation | Active vertices | Storage writes | Storage bytes | Geometry allocations | Allocated bytes |',
    '| ---: | --- | ---: | --- | --- | ---: | ---: | ---: | ---: |',
    ...(report.summary?.flatMap(formatTraffic) ?? []),
    ''
  ].join('\n');
}
