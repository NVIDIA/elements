// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { WebGPUTestRunner, writeWebGPUCheckpoint } from '@internals/vite/webgpu';
import { buildIdentity, capture, isDigest, perfRoot, playbackDirectory, promote, resolveBuilds } from './builds.mjs';
import { formatCalibrationReport } from './calibration.mjs';
import { diagnosticSizes, formatDiagnostics, summarizeDiagnostics } from './diagnose.mjs';
import { formatLabels, measureLabels, summarizeLabelPairs } from './label-measure.mjs';
import { diagnose, measure } from './measure.mjs';
import {
  formatMarkers,
  formatScattered,
  measureMarkers,
  measureScattered,
  summarizeMarkerPairs,
  summarizeScatteredPairs
} from './scattered-measure.mjs';
import {
  calibrationCount,
  evaluate,
  evaluateCalibration,
  formatReport,
  profileFor,
  sizes,
  sizesFor
} from './score.mjs';
import { formatTrajectories, measureTrajectories, summarizeTrajectoryPairs } from './trajectory-measure.mjs';

const runs = join(perfRoot, 'runs');
const playbackFormats = { diagnose: formatDiagnostics, calibrate: formatCalibrationReport };
const pairedDiagnostics = {
  labels: { workload: '10,000 labels', measure: measureLabels, summarize: summarizeLabelPairs, format: formatLabels },
  markers: {
    harness: 'scattered',
    workload: '10,000 arrows or mesh instances',
    measure: measureMarkers,
    summarize: summarizeMarkerPairs,
    format: formatMarkers
  },
  scattered: {
    workload: '10,000 cubes',
    measure: measureScattered,
    summarize: summarizeScatteredPairs,
    format: formatScattered
  },
  trajectories: {
    workload: '1,000 or 10,000 line vertices',
    measure: measureTrajectories,
    summarize: summarizeTrajectoryPairs,
    format: formatTrajectories
  }
};

export function* schedule(mode, scenario = 'fixed') {
  if (mode === 'diagnose') {
    for (const points of diagnosticSizes) yield { side: 'candidate', points };
    return;
  }
  if (mode === 'calibrate') {
    yield* schedulePairs(profileFor(mode).rounds, [{ points: sizes[0] }], calibrationCount);
    return;
  }
  const diagnostic = Object.hasOwn(pairedDiagnostics, mode);
  const { rounds } = profileFor(diagnostic ? 'verify' : mode);
  const workloads = diagnostic ? [{}] : sizesFor(scenario).map(points => ({ points }));
  yield* schedulePairs(rounds, workloads);
}

function* schedulePairs(rounds, workloads, comparisons = 1) {
  const sides = ['baseline', 'candidate'];
  for (let pair = 0; pair < rounds * comparisons; pair++) {
    const round = (pair % rounds) + 1;
    const comparison = comparisons === 1 ? {} : { comparison: Math.floor(pair / rounds) + 1 };
    for (const workload of workloads) {
      for (const side of sides) yield { side, round, ...comparison, ...workload };
    }
    sides.reverse();
  }
}

function createRunner(root, mode) {
  const diagnostic = pairedDiagnostics[mode];
  const harness = diagnostic ? (diagnostic.harness ?? mode) : 'index';
  return new WebGPUTestRunner({
    mode: 'measure',
    projectRoot: root,
    harnessPath: `${playbackDirectory}/${harness}.html`
  });
}

export async function runRow(runner, report, slot) {
  const diagnostic = pairedDiagnostics[report.mode];
  try {
    await runner.open();
    const profile = report.scenario === 'fixed' ? String(slot.points) : `${slot.points}-${report.scenario}`;
    const options = { profile: diagnostic ? report.mode : profile, readyTimeout: 90_000 };
    const measurePass = async ({ observeWebGPU = false } = {}) => {
      const { environment, result } = await runner.measure(
        { ...options, environment: report.environment, observeWebGPU },
        session =>
          diagnostic
            ? diagnostic.measure(session, observeWebGPU, slot.side)
            : measurePlayback(session, slot.points, report)
      );
      validateMeasurement(slot, result);
      report.environment ??= environment;
      return result;
    };
    const row = { ...slot, ...(await measurePass()) };
    if (diagnostic) {
      const observed = await measurePass({ observeWebGPU: true });
      row.observed = observed.samples;
    }
    report.rows.push(row);
  } finally {
    await runner.close();
  }
}

function measurePlayback(session, points, { mode, prepared, scenario }) {
  return mode === 'diagnose'
    ? diagnose(session, points)
    : measure(session, { points, scenario, prepared, ...profileFor(mode) });
}

function validateMeasurement(slot, result) {
  for (const field of ['side', 'round', 'comparison', 'points']) {
    if (Object.hasOwn(result, field) && result[field] !== slot[field]) {
      throw new Error(`Measurement ${field} ${result[field]} differs from the scheduled value ${slot[field]}.`);
    }
  }
}

function describeSlot(mode, slot) {
  const comparison = slot.comparison ? `Comparison ${slot.comparison} · ` : '';
  const step = slot.round ? `Round ${slot.round}` : 'Diagnostic';
  const workload = pairedDiagnostics[mode]?.workload ?? `${slot.points} points`;
  return `${comparison}${step} · ${workload} · ${slot.side}`;
}

async function collect(report, output) {
  if (!/^AC( power)?$/iu.test(process.env.WEBGPU_TEST_POWER_STATE ?? '')) {
    throw new Error('Connect to power and set WEBGPU_TEST_POWER_STATE=AC before measuring.');
  }
  const builds = await resolveBuilds(report.mode);
  try {
    report.harnessHash = builds.harnessHash;
    if (builds.baseline) report.baseline = buildIdentity(builds.baseline, 'baseline');
    report.candidate = buildIdentity(builds.candidate, 'candidate');
    for (const slot of schedule(report.mode, report.scenario)) {
      const label = describeSlot(report.mode, slot);
      console.log(label);
      try {
        await runRow(createRunner(builds[slot.side].root, report.mode), report, slot);
        await writeWebGPUCheckpoint(join(output, 'results.json'), report);
      } catch (cause) {
        throw new Error(`${label} · ${cause}`, { cause });
      }
    }
  } finally {
    await builds.cleanup();
  }
}

async function run(mode, prepared = false, scenario = 'fixed') {
  const id = new Date().toISOString().replaceAll(':', '-');
  const output = join(runs, id);
  const timing =
    'Color timestamps record when the CPU submits work to the GPU queue. These runs do not measure GPU completion or display presentation. Animation frame intervals only estimate display cadence.';
  const report = { mode, id, prepared, scenario, timing, rows: [] };
  const diagnostic = pairedDiagnostics[mode];
  await mkdir(output, { recursive: true });
  try {
    await collect(report, output);
    if (mode === 'diagnose') {
      report.summary = summarizeDiagnostics(report.rows);
      report.exitCode = 0;
    } else if (diagnostic) {
      report.summary = diagnostic.summarize(report.rows);
      report.exitCode = 0;
    } else {
      Object.assign(report, mode === 'calibrate' ? evaluateCalibration(report) : evaluate(report));
    }
  } catch (error) {
    Object.assign(report, { verdict: 'invalid', exitCode: 3, error: String(error) });
  }
  const format = playbackFormats[mode] ?? diagnostic?.format ?? formatReport;
  await writeWebGPUCheckpoint(join(output, 'results.json'), report);
  const markdown = [format(report), timing, ''].join('\n');
  await writeFile(join(output, 'report.md'), markdown);
  console.log(markdown, '\n', output);
  process.exitCode = report.exitCode;
}

async function promoteRun(id) {
  if (!/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z$/u.test(id)) throw new Error('Expected a verify run ID.');
  const report = JSON.parse(await readFile(join(runs, id, 'results.json'), 'utf8'));
  const fullComparison = report.scenario === undefined || report.scenario === 'fixed';
  if (
    report.id !== id ||
    report.mode !== 'verify' ||
    !fullComparison ||
    report.exitCode !== 0 ||
    report.error !== undefined ||
    !isDigest(report.harnessHash)
  ) {
    throw new Error('Only a passing verify run can become a reference.');
  }
  buildIdentity(report.baseline, 'baseline');
  const { exitCode, verdict } = evaluate(report);
  if (exitCode !== 0 || verdict !== report.verdict) throw new Error('The saved measurements failed verification.');
  await promote(report.candidate?.hash, report.candidate);
  console.log('Approved reference', report.candidate.hash);
}

async function main(args) {
  if (args[0] === '--') args.shift();
  const [mode, id] = args;
  if (args.length === 2 && mode === 'promote') return promoteRun(id);
  if (args.length === 1 && mode === 'capture') return console.log('Captured baseline', (await capture()).hash);
  if (args.length === 1 && (Object.hasOwn(playbackFormats, mode) || Object.hasOwn(pairedDiagnostics, mode)))
    return run(mode);
  if (['quick', 'verify', 'reference'].includes(mode)) {
    const flags = args.slice(1);
    const prepared = flags.includes('--prepared');
    const scenarios = flags.filter(flag => flag !== '--prepared');
    if (flags.length === scenarios.length + Number(prepared) && scenarios.length <= 1) {
      const [scenario] = scenarios;
      if (scenario === undefined) return run(mode, prepared);
      if (scenario === '--variable' || scenario === '--alternating') return run(mode, prepared, scenario.slice(2));
    }
  }
  throw new Error(
    'Use capture, calibrate, diagnose, labels, scattered, markers, trajectories, quick|verify|reference [--prepared] [--variable|--alternating] or promote <verify-run-id>.'
  );
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 3;
  });
}
