// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { buildSides as sides } from '@internals/testing/performance';
import { getWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import type { BuildSide } from '@internals/testing/performance';
import type { WebGPUObserverSnapshot } from '@internals/vite/webgpu';
import { boxCount, selectChangedBoxes, type BoxDistribution } from '../fixtures/playback/box-patterns.ts';
import type { MarkerProfile as Marker } from '../fixtures/playback/markers.ts';
import type { sample } from '../fixtures/playback/scattered.ts';
import type * as Fixture from '../fixtures/playback/scattered.ts';
import { measureProfiles, pairProfiles, type ProfileRow, type ProfileSession } from './profile-measure.ts';
import { summarizeTimes } from './score.ts';

type EditSample = Awaited<ReturnType<typeof sample>>;

interface UpdateProfile {
  changes: number;
  distribution: BoxDistribution;
  indices: number[];
  marker?: Marker;
}

interface ScatteredSample {
  mode: string;
  rate: number;
  scheduled: number;
  edits: { index: number; editMs: number; submittedMs: number | null }[];
}

interface UpdateTraffic {
  writes: { bufferId: number | null; offset: number; size: number }[];
  submissions: number;
  staticWrites?: readonly unknown[];
  geometryAllocations?: readonly unknown[];
}

interface ObservedUpdate {
  stride: number;
  edits: { submittedMs: number | null }[];
  traffic?: UpdateTraffic;
}

type ScatteredRow = ProfileRow<ScatteredSample, ObservedUpdate & { mode: string }>;
type UploadSummary = ReturnType<typeof validateWrites> & { staticWrites?: number; geometryAllocations?: number };

const editRate = 30;
const warmup = 8;
const timedUpdates = 60;
const geometryUsage = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | 0x10;
export const scatteredProfiles = [100, 1_000].flatMap(changes =>
  (['contiguous', 'evenly spaced', 'random'] as const).map(distribution => ({
    changes,
    distribution,
    indices: selectChangedBoxes(distribution, changes)
  }))
);
export const markerProfiles = (['nve-scene-arrows', 'nve-scene-mesh'] as const).flatMap(tag =>
  (['position', 'orientation', 'color'] as const).flatMap(edit =>
    scatteredProfiles.filter(profile => profile.changes === 100).map(profile => ({ ...profile, marker: { tag, edit } }))
  )
);

export function measureScattered(session: ProfileSession<typeof Fixture>, observed: boolean, side: BuildSide) {
  return measureUpdates(scatteredProfiles, session, { observed, side });
}

export function measureMarkers(session: ProfileSession<typeof Fixture>, observed: boolean, side: BuildSide) {
  return measureUpdates(markerProfiles, session, { observed, side });
}

function profileMetadata({ changes, distribution, marker }: UpdateProfile) {
  return { changes, distribution, ...(marker && { marker }) };
}

function measureUpdates(
  profiles: readonly UpdateProfile[],
  session: ProfileSession<typeof Fixture>,
  { observed, side }: { observed: boolean; side: BuildSide }
) {
  return measureProfiles(session, profiles, {
    observed,
    readRefreshRate: () => session.call('readRefreshRate'),
    async prepare(profile, refreshHz) {
      const { distribution, indices, marker } = profile;
      const publication = await session.call('prepare', indices, distribution, marker);
      if (side === 'candidate' && !publication.supportsBatch)
        throw new Error('The candidate lacks batched range publication.');
      return {
        warmup: () => session.call('sample', { rate: editRate, scheduled: warmup, refreshHz }),
        sample: () =>
          session.call('sample', {
            rate: editRate,
            scheduled: observed ? 1 : timedUpdates,
            refreshHz,
            ...(marker?.edit === 'color' && { verifyOutput: true })
          }),
        collect(result: EditSample) {
          const finalSubmission = result.edits.at(-1)?.submittedMs;
          if (finalSubmission === undefined || finalSubmission === null)
            throw new Error(`The final ${describeProfile(profile)} edit did not reach a color submission.`);
          return { ...profileMetadata(profile), ...publication, ...result };
        },
        traffic: snapshot => collectTraffic(snapshot, marker),
        checkOutput: () => session.call('checkOutput')
      };
    }
  });
}

function collectTraffic(snapshot: WebGPUObserverSnapshot, marker?: Marker): UpdateTraffic {
  const writes = getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage).map(({ bufferId, offset, size }) => ({
    bufferId,
    offset,
    size
  }));
  const traffic = { writes, submissions: snapshot.submits.length };
  if (!marker) return traffic;
  const indexAndVertexUsage = geometryUsage & ~WEBGPU_BUFFER_USAGE.storage;
  return {
    ...traffic,
    staticWrites: getWebGPUWrites(snapshot, indexAndVertexUsage),
    geometryAllocations: snapshot.buffers.filter(
      buffer => buffer.epoch === snapshot.epoch && (buffer.usage & geometryUsage) !== 0
    )
  };
}

export function validateScatteredWrites(sample: ObservedUpdate, indices: readonly number[]) {
  return validateWrites(sample, indices, { kind: 'cube', budget: 1.05 });
}

export function validateMarkerWrites(sample: ObservedUpdate, indices: readonly number[]) {
  const { staticWrites, geometryAllocations } = sample.traffic ?? {};
  if (!staticWrites || !geometryAllocations) throw new Error('The observed marker traffic is missing.');
  if (staticWrites.length) throw new Error('The instance edit rewrote static geometry.');
  if (geometryAllocations.length) throw new Error('The instance edit allocated a geometry buffer.');
  return { ...validateWrites(sample, indices, { kind: 'marker', budget: 1 }), staticWrites: 0, geometryAllocations: 0 };
}

function validateWrites(
  sample: ObservedUpdate,
  indices: readonly number[],
  { kind, budget }: { kind: 'cube' | 'marker'; budget: number }
) {
  const { stride, traffic, edits } = sample;
  if (!traffic) throw new Error('The observed upload is missing.');
  const { writes, submissions } = traffic;
  const [edit] = edits;
  if (edits.length !== 1 || !edit || edit.submittedMs === null || submissions !== 1) {
    throw new Error(`The observed window must submit one ${kind} update.`);
  }
  const [firstWrite] = writes;
  if (!firstWrite || firstWrite.bufferId === null || new Set(writes.map(write => write.bufferId)).size !== 1) {
    throw new Error(`The observed upload must target one ${kind} storage buffer.`);
  }
  const bytes = measureUploadCoverage(writes, indices, { stride, kind });
  const expectedBytes = indices.length * stride;
  if (bytes > expectedBytes * budget) {
    throw new Error(
      `The observed upload used ${bytes} bytes for ${expectedBytes} dirty bytes, exceeding the ${budget}× budget.`
    );
  }
  return { bytes, expectedBytes, writes: writes.length, submissions };
}

function measureUploadCoverage(
  writes: UpdateTraffic['writes'],
  indices: readonly number[],
  { stride, kind }: { stride: number; kind: string }
) {
  const uploaded = new Uint8Array(boxCount);
  let bytes = 0;
  for (const { offset, size } of writes) {
    if (offset < 0 || size <= 0 || offset % stride || size % stride || offset + size > boxCount * stride) {
      throw new Error(`Invalid ${kind} storage write at ${offset} for ${size} bytes.`);
    }
    uploaded.fill(1, offset / stride, (offset + size) / stride);
    bytes += size;
  }
  const missing = indices.find(index => uploaded[index] !== 1);
  if (missing !== undefined) throw new Error(`The observed upload omitted dirty ${kind} ${missing}.`);
  return bytes;
}

export function summarizeScattered({ rate, scheduled, edits, mode }: ScatteredSample) {
  const completed = edits.flatMap(edit => (edit.submittedMs === null ? [] : [edit.submittedMs]));
  return {
    mode,
    scheduled,
    skipped: scheduled - edits.length,
    dropped: edits.length - completed.length,
    late: edits.filter(edit => edit.submittedMs !== null && edit.submittedMs > ((edit.index + 1) * 1000) / rate).length,
    cpu: summarizeTimes(edits.map(edit => edit.editMs)),
    interval: summarizeTimes(
      completed.flatMap((submitted, index) => {
        const previous = completed[index - 1];
        return previous === undefined ? [] : [submitted - previous];
      })
    )
  };
}

export function summarizeScatteredPairs(rows: readonly ScatteredRow[]) {
  return summarizePairs(rows, scatteredProfiles, validateScatteredWrites);
}

export function summarizeMarkerPairs(rows: readonly ScatteredRow[]) {
  return summarizePairs(rows, markerProfiles, validateMarkerWrites);
}

function describeProfile({ changes, distribution, marker }: UpdateProfile) {
  return marker
    ? `${changes} ${distribution} ${marker.tag} ${marker.edit} changes`
    : `${changes} ${distribution} changes`;
}

function summarizePairs(
  rows: readonly ScatteredRow[],
  profiles: readonly UpdateProfile[],
  validate: (sample: ObservedUpdate, indices: readonly number[]) => UploadSummary
) {
  const summaries = pairProfiles(rows, profiles, (sample, observed, { profile, side, round }) => {
    const native = summarizeScattered(sample);
    if (native.interval.count === 0) {
      throw new Error(`${side}, round ${round}, ${describeProfile(profile)} produced no submission intervals.`);
    }
    if (native.mode !== observed.mode) throw new Error(`The ${side} publication mode changed between passes.`);
    try {
      return { ...native, traffic: validate(observed, profile.indices) };
    } catch (error) {
      throw new Error(
        `${side}, round ${round}, ${describeProfile(profile)}. ${error instanceof Error ? error.message : String(error)}`,
        { cause: error }
      );
    }
  });
  return summaries.map(({ profile, pairs }) => ({ ...profileMetadata(profile), pairs }));
}

function formatTiming({ pairs, ...profile }: ReturnType<typeof summarizePairs>[number]) {
  const sideCells = (side: BuildSide) => {
    const runs = pairs.map(pair => pair[side]);
    const mode = runs[0]?.mode;
    const cpu = summarizeTimes(runs.map(run => Number(run.cpu.p95))).p50;
    const interval = summarizeTimes(runs.map(run => Number(run.interval.p95))).p50;
    const sum = (key: 'skipped' | 'dropped' | 'late' | 'scheduled') => runs.reduce((total, run) => total + run[key], 0);
    return `${mode} | ${cpu?.toFixed(2) ?? '—'} | ${interval?.toFixed(2) ?? '—'} | ${sum('skipped')}/${sum('dropped')}/${sum('late')} of ${sum('scheduled')}`;
  };
  const delta = summarizeTimes(
    pairs.map(({ baseline, candidate }) => Number(candidate.cpu.p95) - Number(baseline.cpu.p95))
  ).p50;
  return `| ${formatProfile(profile)} | ${sideCells('baseline')} | ${sideCells('candidate')} | ${delta?.toFixed(2) ?? '—'} |`;
}

interface ScatteredReport {
  error?: string;
  baseline?: { hash?: string };
  candidate?: { hash?: string };
  harnessHash?: string;
  environment?: unknown;
  summary?: ReturnType<typeof summarizePairs>;
}

export function formatScattered(report: ScatteredReport) {
  return formatComparison(report, { markers: false });
}

export function formatMarkers(report: ScatteredReport) {
  return formatComparison(report, { markers: true });
}

function formatProfile({ marker, changes, distribution }: Omit<UpdateProfile, 'indices'>) {
  return `${marker ? `${marker.tag} | ${marker.edit} | ` : ''}${changes} | ${distribution}`;
}

function formatTraffic({ pairs, ...profile }: ReturnType<typeof summarizePairs>[number]) {
  return pairs.flatMap(pair =>
    sides.map(side => {
      const { writes, bytes, expectedBytes, submissions, staticWrites, geometryAllocations } = pair[side].traffic;
      const resources = profile.marker ? ` ${staticWrites} | ${geometryAllocations} |` : '';
      return `| ${pair.round} | ${side} | ${formatProfile(profile)} | ${writes} | ${bytes} | ${expectedBytes} | ${submissions} |${resources}`;
    })
  );
}

function formatComparison(report: ScatteredReport, { markers }: { markers: boolean }) {
  const title = markers ? 'Scene detection marker updates' : 'Scene scattered cube updates';
  if (report.error) return `# ${title}\n\nInvalid measurement\n\n${report.error}\n`;
  const { summary = [], baseline = {}, candidate = {} } = report;
  const { interval, profile, columns, alignment, resourceColumns, resourceAlignment } = comparisonLabels(markers);
  return [
    `# ${title}`,
    '',
    `Baseline \`${baseline.hash}\`, candidate \`${candidate.hash}\`.`,
    `Browser workload \`${report.harnessHash}\`.`,
    '',
    `Environment \`${JSON.stringify(report.environment)}\`.`,
    '',
    `## Native CPU time and ${interval} submission intervals`,
    '',
    `Each profile edits ${profile} at ${editRate} Hz. The profile warms up for ${warmup} edits and schedules ${timedUpdates} timed edits.`,
    markers
      ? 'CPU time covers packed position, orientation, or color writes and publication calls. Arrow headings use the orientation in their packed records. Ranges are prepared before timing. Intervals use consecutive color submissions. Each run checks two changed instances and a clean control.'
      : 'CPU time covers the packed position writes and publication calls. The harness precomputes the indices and range objects and passes random ranges in their original seeded order. Intervals use consecutive color submissions associated with cube edits. The harness verifies two dirty cubes after each run.',
    'The table shows the median p95 across three paired rounds, the median of candidate minus baseline CPU p95 within each pair, and total skipped, dropped, and late updates. Skipped releases never publish. Dropped edits publish without a matching submission. Late edits submit after the next release deadline.',
    '',
    `| ${columns} | Baseline mode | CPU p95 ms | Interval p95 ms | Skipped/dropped/late | Candidate mode | CPU p95 ms | Interval p95 ms | Skipped/dropped/late | Paired CPU p95 delta ms |`,
    `| ${alignment} | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |`,
    ...summary.map(formatTiming),
    '',
    '## Separate WebGPU observation',
    '',
    markers
      ? 'The window covers one update after warmup. Instance writes must cover exactly the dirty records in one storage buffer. The edit must leave static vertex and index buffers untouched and allocate no geometry buffers. See `results.json` for write offsets and the native samples in each round.'
      : 'The window covers one update after warmup. Storage writes must cover every dirty cube within 1.05× the expected bytes. The harness snapshots traffic before picking the output probes. See `results.json` for write offsets and the native samples in each round.',
    '',
    `| Round | Build | ${columns} | Storage writes | Storage bytes | Dirty bytes | Submissions |${resourceColumns}`,
    `| ---: | --- | ${alignment} | ---: | ---: | ---: | ---: |${resourceAlignment}`,
    ...summary.flatMap(formatTraffic),
    ''
  ].join('\n');
}

function comparisonLabels(markers: boolean) {
  const count = boxCount.toLocaleString('en-US');
  const interval = markers ? 'marker' : 'box';
  const profile = markers ? `100 of ${count} instances` : `100 or 1,000 of ${count} cube slots`;
  const columns = markers ? 'Layer | Edited field | Changes | Distribution' : 'Changes | Distribution';
  const alignment = markers ? '--- | --- | ---: | ---' : '---: | ---';
  const resourceColumns = markers ? ' Static writes | Geometry allocations |' : '';
  const resourceAlignment = markers ? ' ---: | ---: |' : '';
  return { interval, profile, columns, alignment, resourceColumns, resourceAlignment };
}
