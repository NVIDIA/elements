// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { WebGPUTestRunner } from '@internals/vite/webgpu';
import { capture, perfRoot, promote, resolveBuilds } from './builds.mjs';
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

export function checkEnvironment(previous, current) {
  const { refreshHz, ...settings } = current;
  if (!Number.isFinite(refreshHz) || refreshHz <= 0) throw new Error('Missing display refresh measurement.');
  if (!previous) return;
  const { refreshHz: initial, ...expected } = previous;
  if (!isDeepStrictEqual(expected, settings) || Math.abs(refreshHz / initial - 1) > 0.05) {
    throw new Error('Browser, device, viewport, power or refresh rate changed. Repeat under stable conditions.');
  }
}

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

async function runRow(root, report, slot) {
  const diagnostic = pairedDiagnostics[report.mode];
  const harness = diagnostic ? (diagnostic.harness ?? report.mode) : 'index';
  const runner = new WebGPUTestRunner({
    mode: 'measure',
    projectRoot: root,
    harnessPath: `performance/perf/${harness}.html`
  });
  try {
    await runner.open();
    const profile = report.scenario === 'fixed' ? String(slot.points) : `${slot.points}-${report.scenario}`;
    const options = { profile: diagnostic ? report.mode : profile, readyTimeout: 90_000 };
    const measureRow = session =>
      diagnostic ? diagnostic.measure(session, false, slot.side) : measurePlayback(session, slot.points, report);
    const result = await runSession(runner, report, options, measureRow);
    const row = { ...slot, ...result };
    if (diagnostic) {
      const { samples } = await runSession(runner, report, { ...options, observeWebGPU: true }, session =>
        diagnostic.measure(session, true, slot.side)
      );
      row.observed = samples;
    }
    report.rows.push(row);
  } finally {
    await runner.close();
  }
}

async function runSession(runner, report, options, measureRow) {
  const session = await runner.load(options);
  try {
    await session.page.bringToFront();
    await session.page.evaluate(() => {
      globalThis.lostVisibility = globalThis.document.hidden;
      globalThis.document.addEventListener('visibilitychange', () => {
        globalThis.lostVisibility ||= globalThis.document.hidden;
      });
    });
    const { adapter, browser, host, viewport, devicePixelRatio, powerState } = await runner.environmentReport(session);
    const result = await measureWithTimeout(() => measureRow(session));
    if (await session.page.evaluate(() => globalThis.lostVisibility)) throw new Error('Playback page was hidden.');
    const environment = { adapter, browser, host, viewport, devicePixelRatio, powerState, refreshHz: result.refreshHz };
    checkEnvironment(report.environment, environment);
    report.environment ??= environment;
    return result;
  } finally {
    await session.close();
  }
}

function measurePlayback(session, points, { mode, prepared, scenario }) {
  return mode === 'diagnose'
    ? diagnose(session, points)
    : measure(session, { points, scenario, prepared, ...profileFor(mode) });
}

async function measureWithTimeout(measureRow) {
  // A hung pick or a stalled browser must not block verification indefinitely.
  let timer;
  try {
    return await Promise.race([
      measureRow(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Playback failed to finish in 90 seconds.')), 90_000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function identity({ hash, commit, status, dirty, createdAt }) {
  return { hash, commit, status, dirty, createdAt };
}

async function collect(report, output) {
  if (!/^AC( power)?$/iu.test(process.env.WEBGPU_TEST_POWER_STATE ?? '')) {
    throw new Error('Connect to power and set WEBGPU_TEST_POWER_STATE=AC before measuring.');
  }
  const builds = await resolveBuilds(report.mode);
  try {
    report.harnessHash = builds.harnessHash;
    if (builds.baseline) report.baseline = identity(builds.baseline);
    report.candidate = identity(builds.candidate);
    for (const slot of schedule(report.mode, report.scenario)) {
      const comparison = slot.comparison ? `Comparison ${slot.comparison} · ` : '';
      const step = slot.round ? `Round ${slot.round}` : 'Diagnostic';
      const workload = pairedDiagnostics[report.mode]?.workload ?? `${slot.points} points`;
      console.log(`${comparison}${step} · ${workload} · ${slot.side}`);
      await runRow(builds[slot.side].root, report, slot);
      await writeFile(join(output, 'results.json'), JSON.stringify(report));
    }
  } finally {
    await builds.cleanup();
  }
}

async function run(mode, prepared = false, scenario = 'fixed') {
  const id = new Date().toISOString().replaceAll(':', '-');
  const output = join(runs, id);
  const report = { mode, id, prepared, scenario, rows: [] };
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
  const markdown = format(report);
  await writeFile(join(output, 'results.json'), JSON.stringify(report));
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
    evaluate(report).exitCode !== 0
  ) {
    throw new Error('Only a passing verify run can become a reference.');
  }
  await promote(report.candidate.hash, report.candidate);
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
