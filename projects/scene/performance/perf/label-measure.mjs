// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getWebGPUWrites, WEBGPU_BUFFER_USAGE } from '@internals/vite/webgpu';
import { summarizeTimes } from './score.mjs';

const profiles = [
  { changes: 1, rate: 10, scheduled: 40, observe: 1 },
  { changes: 100, rate: 10, scheduled: 60, observe: 20 },
  { changes: 100, rate: 30, scheduled: 180, observe: 60 }
];

export async function measureLabels(session, observed) {
  const refreshHz = await session.call('readRefreshRate');
  const samples = [];
  for (const { changes, rate, scheduled, observe } of profiles) {
    await session.call('prepare', changes);
    await session.call('sample', { rate, scheduled: rate, refreshHz });
    await session.call('reset');
    if (observed) await session.resetObserver();
    const sample = await session.call('sample', { rate, scheduled: observed ? observe : scheduled, refreshHz });
    if (observed) {
      const snapshot = await session.snapshotObserver();
      sample.traffic = {
        writes: getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage).map(({ offset, size }) => ({ offset, size })),
        submissions: snapshot.submits.length
      };
    }
    samples.push({ changes, ...sample });
  }
  if (session.errors.length > 0) throw new Error(session.errors.join('\n'));
  return { refreshHz, samples };
}

export function summarizeLabels({ rate, scheduled, edits }) {
  const completed = edits.filter(edit => edit.submittedMs !== null);
  const onTime = completed.filter(edit => edit.submittedMs <= (edit.index + 1) * (1000 / rate)).length;
  return {
    submitted: completed.length,
    missed: scheduled - onTime,
    timing: summarizeTimes(completed.map(({ publishMs, submittedMs }) => submittedMs - publishMs))
  };
}

export function summarizeLabelPairs(rows) {
  const rounds = Map.groupBy(rows, row => row.round);
  return profiles.map(({ changes, rate, scheduled }, index) => {
    const pairs = [...rounds].map(([round, pair]) => {
      const baseline = summarizeLabels(pair.find(row => row.side === 'baseline').samples[index]);
      const candidate = summarizeLabels(pair.find(row => row.side === 'candidate').samples[index]);
      const p95DeltaMs = candidate.timing.p95 - baseline.timing.p95;
      return { round, baseline, candidate, p95DeltaMs };
    });
    return {
      changes,
      rate,
      p95DeltaMs: summarizeTimes(pairs.map(pair => pair.p95DeltaMs)).p50,
      baselineMisses: pairs.reduce((total, pair) => total + pair.baseline.missed, 0),
      candidateMisses: pairs.reduce((total, pair) => total + pair.candidate.missed, 0),
      scheduled: scheduled * rounds.size,
      pairs
    };
  });
}

export function formatLabels(report) {
  const environment = report.environment && JSON.stringify(report.environment);
  if (report.error) return `# Scene label updates\n\nInvalid measurement\n\n${report.error}\n`;
  const timing = report.summary.map(
    ({ changes, rate, p95DeltaMs, baselineMisses, candidateMisses, scheduled, pairs }) => {
      const median = side => summarizeTimes(pairs.map(pair => pair[side].timing.p95)).p50.toFixed(2);
      return `| ${changes} | ${rate} | ${median('baseline')} | ${median('candidate')} | ${p95DeltaMs.toFixed(2)} | ${baselineMisses}/${scheduled} | ${candidateMisses}/${scheduled} |`;
    }
  );
  const observed = report.rows.flatMap(({ round, side, observed: samples }) =>
    samples.map(sample => {
      const { writes, submissions } = sample.traffic;
      const bytes = writes.reduce((total, write) => total + write.size, 0);
      return `| ${round} | ${side} | ${sample.changes} | ${sample.rate} | ${sample.edits.length} | ${summarizeLabels(sample).submitted} | ${writes.length} | ${bytes} | ${submissions} |`;
    })
  );
  return [
    '# Scene label updates',
    '',
    `Baseline \`${report.baseline.hash}\`, candidate \`${report.candidate.hash}\`.`,
    `Browser workload \`${report.harnessHash}\`.`,
    '',
    `Environment \`${environment}\`.`,
    '',
    '## Native CPU time through the color submission with current text',
    '',
    'Each scene contains 10,000 labels. Single edits alternate `car 123` and `car 124`. Batches change 100 contiguous labels with a car number, speed, and confidence.',
    'The harness timestamps each color submission before requesting a cropped canvas readback of the first changed label. It compares the result with separately rendered reference text. Readback can affect later frame pacing.',
    'Percentiles cover completed edits. A miss means the scheduled edit failed to reach a matching submission within one period, including skipped edits.',
    'The table reports the median p95 for each build, the median of candidate minus baseline p95 within each pair, and misses across all rounds. A complete diagnostic measurement exits successfully. See `results.json` for individual rounds.',
    '',
    '| Changes | Hz | Baseline p95 ms | Candidate p95 ms | Paired p95 delta ms | Baseline misses | Candidate misses |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...timing,
    '',
    '## Separate WebGPU observation',
    '',
    'Storage writes and queue submissions are totals for each observed window. The single-edit window contains `car 123` → `car 124`.',
    '',
    '| Round | Build | Changes | Hz | Published | Completed | Storage writes | Storage bytes | Submissions |',
    '| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...observed,
    ''
  ].join('\n');
}
