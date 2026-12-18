// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import { boxCount, selectChangedBoxes } from './box-patterns.js';
import { summarizeTimes } from './score.mjs';

const rate = 30;
const warmup = 8;
const scheduled = 60;
const sides = ['baseline', 'candidate'];
const geometryUsage = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | 0x10;
export const scatteredProfiles = [100, 1_000].flatMap(changes =>
  ['contiguous', 'evenly spaced', 'random'].map(distribution => ({
    changes,
    distribution,
    indices: selectChangedBoxes(distribution, changes)
  }))
);
const markerProfiles = ['nve-scene-arrows', 'nve-scene-mesh'].flatMap(tag =>
  ['position', 'orientation', 'color'].flatMap(edit =>
    scatteredProfiles.filter(profile => profile.changes === 100).map(profile => ({ ...profile, marker: { tag, edit } }))
  )
);

export function measureScattered(session, observed, side) {
  return measureProfiles(scatteredProfiles, session, observed, side);
}

export function measureMarkers(session, observed, side) {
  return measureProfiles(markerProfiles, session, observed, side);
}

async function measureProfiles(profiles, session, observed, side) {
  const refreshHz = await session.call('readRefreshRate');
  const samples = [];
  for (const profile of profiles) {
    const { changes, distribution, indices, marker } = profile;
    const publication = await session.call('prepare', indices, distribution, marker);
    if (side === 'candidate' && !publication.supportsBatch)
      throw new Error('The candidate lacks batched range publication.');
    await session.call('sample', { rate, scheduled: warmup, refreshHz });
    if (observed) await session.resetObserver();
    const sample = await session.call('sample', {
      rate,
      scheduled: observed ? 1 : scheduled,
      refreshHz,
      ...(marker?.edit === 'color' && { verifyOutput: true })
    });
    if (observed) sample.traffic = collectTraffic(await session.snapshotObserver(), marker);
    if (sample.edits.at(-1)?.submittedMs == null)
      throw new Error(`The final ${describeProfile(profile)} edit did not reach a color submission.`);
    await session.call('checkOutput');
    samples.push({ changes, distribution, ...(marker && { marker }), ...publication, ...sample });
  }
  if (session.errors.length > 0) throw new Error(session.errors.join('\n'));
  return { refreshHz, samples };
}

function collectTraffic(snapshot, marker) {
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

export function validateScatteredWrites(sample, indices) {
  return validateWrites(sample, indices, false);
}

function validateMarkerWrites(sample, indices) {
  const { staticWrites, geometryAllocations } = sample.traffic;
  if (staticWrites.length) throw new Error('The instance edit rewrote static geometry.');
  if (geometryAllocations.length) throw new Error('The instance edit allocated a geometry buffer.');
  return { ...validateWrites(sample, indices, true), staticWrites: 0, geometryAllocations: 0 };
}

function validateWrites(sample, indices, exact) {
  const { stride, traffic, edits } = sample;
  const { writes, submissions } = traffic;
  const kind = exact ? 'marker' : 'cube';
  if (edits.length !== 1 || edits[0].submittedMs === null || submissions !== 1) {
    throw new Error(`The observed window must submit one ${kind} update.`);
  }
  if (new Set(writes.map(write => write.bufferId)).size !== 1 || writes[0].bufferId === null) {
    throw new Error(`The observed upload must target one ${kind} storage buffer.`);
  }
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
  const expectedBytes = indices.length * stride;
  const budget = exact ? 1 : 1.05;
  if (bytes > expectedBytes * budget) {
    throw new Error(
      `The observed upload used ${bytes} bytes for ${expectedBytes} dirty bytes, exceeding the ${budget}× budget.`
    );
  }
  return { bytes, expectedBytes, writes: writes.length, submissions };
}

export function summarizeScattered({ rate, scheduled, edits, mode }) {
  const completed = edits.filter(edit => edit.submittedMs !== null);
  return {
    mode,
    scheduled,
    skipped: scheduled - edits.length,
    dropped: edits.length - completed.length,
    late: completed.filter(edit => edit.submittedMs > ((edit.index + 1) * 1000) / rate).length,
    cpu: summarizeTimes(edits.map(edit => edit.editMs)),
    interval: summarizeTimes(completed.slice(1).map((edit, index) => edit.submittedMs - completed[index].submittedMs))
  };
}

export function summarizeScatteredPairs(rows) {
  return summarizePairs(rows, scatteredProfiles, validateScatteredWrites);
}

export function summarizeMarkerPairs(rows) {
  return summarizePairs(rows, markerProfiles, validateMarkerWrites);
}

function describeProfile({ changes, distribution, marker }) {
  return marker
    ? `${changes} ${distribution} ${marker.tag} ${marker.edit} changes`
    : `${changes} ${distribution} changes`;
}

function summarizePairs(rows, profiles, validate) {
  const rounds = Map.groupBy(rows, row => row.round);
  return profiles.map((profile, index) => {
    const { indices, ...metadata } = profile;
    const pairs = [...rounds].map(([round, pair]) => {
      const [baseline, candidate] = sides.map(side => {
        const row = pair.find(row => row.side === side);
        const native = summarizeScattered(row.samples[index]);
        const observed = row.observed[index];
        if (native.interval.count === 0) {
          throw new Error(`${side}, round ${round}, ${describeProfile(profile)} produced no submission intervals.`);
        }
        if (native.mode !== observed.mode) throw new Error(`The ${side} publication mode changed between passes.`);
        try {
          return { ...native, traffic: validate(observed, indices) };
        } catch (error) {
          throw new Error(`${side}, round ${round}, ${describeProfile(profile)}. ${error.message}`, {
            cause: error
          });
        }
      });
      return { round, baseline, candidate };
    });
    return { ...metadata, pairs };
  });
}

function formatTiming({ pairs, ...profile }) {
  const sideCells = side => {
    const runs = pairs.map(pair => pair[side]);
    const { mode } = runs[0];
    const cpu = summarizeTimes(runs.map(run => run.cpu.p95)).p50;
    const interval = summarizeTimes(runs.map(run => run.interval.p95)).p50;
    const sum = key => runs.reduce((total, run) => total + run[key], 0);
    return `${mode} | ${cpu.toFixed(2)} | ${interval.toFixed(2)} | ${sum('skipped')}/${sum('dropped')}/${sum('late')} of ${sum('scheduled')}`;
  };
  const delta = summarizeTimes(pairs.map(({ baseline, candidate }) => candidate.cpu.p95 - baseline.cpu.p95)).p50;
  return `| ${formatProfile(profile)} | ${sideCells('baseline')} | ${sideCells('candidate')} | ${delta.toFixed(2)} |`;
}

export function formatScattered(report) {
  return formatComparison(report, { markers: false });
}

export function formatMarkers(report) {
  return formatComparison(report, { markers: true });
}

function formatProfile({ marker, changes, distribution }) {
  return `${marker ? `${marker.tag} | ${marker.edit} | ` : ''}${changes} | ${distribution}`;
}

function formatTraffic({ pairs, ...profile }) {
  return pairs.flatMap(pair =>
    sides.map(side => {
      const { writes, bytes, expectedBytes, submissions, staticWrites, geometryAllocations } = pair[side].traffic;
      const resources = profile.marker ? ` ${staticWrites} | ${geometryAllocations} |` : '';
      return `| ${pair.round} | ${side} | ${formatProfile(profile)} | ${writes} | ${bytes} | ${expectedBytes} | ${submissions} |${resources}`;
    })
  );
}

function formatComparison(report, { markers }) {
  const title = markers ? 'Scene detection marker updates' : 'Scene scattered cube updates';
  if (report.error) return `# ${title}\n\nInvalid measurement\n\n${report.error}\n`;
  const count = boxCount.toLocaleString('en-US');
  const interval = markers ? 'marker' : 'box';
  const profile = markers ? `100 of ${count} instances` : `100 or 1,000 of ${count} cube slots`;
  const columns = markers ? 'Layer | Edited field | Changes | Distribution' : 'Changes | Distribution';
  const alignment = markers ? '--- | --- | ---: | ---' : '---: | ---';
  const resourceColumns = markers ? ' Static writes | Geometry allocations |' : '';
  const resourceAlignment = markers ? ' ---: | ---: |' : '';
  return [
    `# ${title}`,
    '',
    `Baseline \`${report.baseline.hash}\`, candidate \`${report.candidate.hash}\`.`,
    `Browser workload \`${report.harnessHash}\`.`,
    '',
    `Environment \`${JSON.stringify(report.environment)}\`.`,
    '',
    `## Native CPU time and ${interval} submission intervals`,
    '',
    `Each profile edits ${profile} at ${rate} Hz. The profile warms up for ${warmup} edits and schedules ${scheduled} timed edits.`,
    markers
      ? 'CPU time covers packed position, orientation, or color writes and publication calls. Arrow headings use the orientation in their packed records. Ranges are prepared before timing. Intervals use consecutive color submissions. Each run checks two changed instances and a clean control.'
      : 'CPU time covers the packed position writes and publication calls. The harness precomputes the indices and range objects and passes random ranges in their original seeded order. Intervals use consecutive color submissions associated with cube edits. The harness verifies two dirty cubes after each run.',
    'The table shows the median p95 across three paired rounds, the median of candidate minus baseline CPU p95 within each pair, and total skipped, dropped, and late updates. Skipped releases never publish. Dropped edits publish without a matching submission. Late edits submit after the next release deadline.',
    '',
    `| ${columns} | Baseline mode | CPU p95 ms | Interval p95 ms | Skipped/dropped/late | Candidate mode | CPU p95 ms | Interval p95 ms | Skipped/dropped/late | Paired CPU p95 delta ms |`,
    `| ${alignment} | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |`,
    ...report.summary.map(formatTiming),
    '',
    '## Separate WebGPU observation',
    '',
    markers
      ? 'The window covers one update after warmup. Instance writes must cover exactly the dirty records in one storage buffer. The edit must leave static vertex and index buffers untouched and allocate no geometry buffers. See `results.json` for write offsets and the native samples in each round.'
      : 'The window covers one update after warmup. Storage writes must cover every dirty cube within 1.05× the expected bytes. The harness snapshots traffic before picking the output probes. See `results.json` for write offsets and the native samples in each round.',
    '',
    `| Round | Build | ${columns} | Storage writes | Storage bytes | Dirty bytes | Submissions |${resourceColumns}`,
    `| ---: | --- | ${alignment} | ---: | ---: | ---: | ---: |${resourceAlignment}`,
    ...report.summary.flatMap(formatTraffic),
    ''
  ].join('\n');
}
