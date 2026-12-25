// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

import { buildSides, type BuildSide } from '@internals/testing/performance';
import { writePerformanceCheckpoint } from '@internals/vite/runners/performance-snapshots.js';
import { WebGPUTestRunner, type WebGPUMeasurementEnvironment, type WebGPUTestSession } from '@internals/vite/webgpu';
import type { CloudScenario } from '../fixtures/playback/cloud-sizes.ts';
import {
  buildIdentity,
  capture,
  isDigest,
  perfRoot,
  playbackDirectory,
  playbackFixtures,
  promote,
  resolveBuilds
} from './builds.ts';
import { formatCalibrationReport } from './calibration.ts';
import { diagnosticSizes, formatDiagnostics, summarizeDiagnostics } from './diagnose.ts';
import { formatLabels, measureLabels, summarizeLabelPairs } from './label-measure.ts';
import { diagnose, measure } from './measure.ts';
import {
  formatMarkers,
  formatScattered,
  measureMarkers,
  measureScattered,
  summarizeMarkerPairs,
  summarizeScatteredPairs
} from './scattered-measure.ts';
import { calibrationCount, evaluate, evaluateCalibration, formatReport, profileFor, sizes, sizesFor } from './score.ts';
import { formatTrajectories, measureTrajectories, summarizeTrajectoryPairs } from './trajectory-measure.ts';

const runs = join(perfRoot, 'runs');
const workloadNames = {
  labels: '10,000 labels',
  markers: '10,000 arrows or mesh instances',
  scattered: '10,000 cubes',
  trajectories: '1,000 or 10,000 line vertices'
};

type ProfileMode = keyof typeof workloadNames;
type ComparisonMode = 'quick' | 'verify' | 'reference' | 'calibrate';
type Mode = ProfileMode | ComparisonMode | 'diagnose';

interface Slot {
  side: BuildSide;
  round?: number;
  comparison?: number;
  points?: number;
}

type ProfileSlot = Slot & { round: number };
type Build = ReturnType<typeof buildIdentity>;

interface Measurement {
  refreshHz: number;
  samples?: readonly unknown[];
}

type MeasurementRow<Result extends Measurement> = Slot & Result & { observed?: Result['samples'] };

interface RunReport<Result extends Measurement> {
  mode: Mode;
  id: string;
  prepared: boolean;
  scenario: CloudScenario;
  timing: string;
  rows: MeasurementRow<Result>[];
  baseline?: Build;
  candidate?: Build;
  harnessHash?: string;
  environment?: WebGPUMeasurementEnvironment;
  verdict?: string;
  exitCode?: number;
  error?: string;
}

type MeasureSlot<Result extends Measurement> = (
  session: WebGPUTestSession,
  observed: boolean,
  slot: Slot
) => Promise<Result>;

type MeasurementRunner<Result extends Measurement> = Pick<WebGPUTestRunner, 'open' | 'close'> & {
  measure(
    options: Parameters<WebGPUTestRunner['measure']>[0],
    measure: (session: WebGPUTestSession) => Promise<Result>
  ): Promise<{ environment?: WebGPUMeasurementEnvironment; result: Result }>;
};

function isProfileMode(mode: string): mode is ProfileMode {
  return Object.hasOwn(workloadNames, mode);
}

export function schedule(mode: ProfileMode, scenario?: CloudScenario): IterableIterator<ProfileSlot>;
export function schedule(mode: Mode, scenario?: CloudScenario): IterableIterator<Slot>;
export function* schedule(mode: Mode, scenario: CloudScenario = 'fixed'): IterableIterator<Slot> {
  if (mode === 'diagnose') {
    for (const points of diagnosticSizes) yield { side: 'candidate', points };
    return;
  }
  if (mode === 'calibrate') {
    yield* schedulePairs(profileFor(mode).rounds, [{ points: sizes[0] }], calibrationCount);
    return;
  }
  const diagnostic = isProfileMode(mode);
  const { rounds } = profileFor(diagnostic ? 'verify' : mode);
  const workloads = diagnostic ? [{}] : sizesFor(scenario).map(points => ({ points }));
  yield* schedulePairs(rounds, workloads);
}

function* schedulePairs(
  rounds: number,
  workloads: Pick<Slot, 'points'>[],
  comparisons = 1
): IterableIterator<ProfileSlot> {
  const sides = [...buildSides];
  for (let pair = 0; pair < rounds * comparisons; pair++) {
    const round = (pair % rounds) + 1;
    const comparison = comparisons === 1 ? {} : { comparison: Math.floor(pair / rounds) + 1 };
    for (const workload of workloads) {
      for (const side of sides) yield { side, round, ...comparison, ...workload };
    }
    sides.reverse();
  }
}

function createRunner(projectRoot: string, mode: Mode) {
  const fixture = playbackFixtures[isProfileMode(mode) ? mode : 'playback'];
  return new WebGPUTestRunner({ mode: 'measure', projectRoot, fixture: `${playbackDirectory}/${fixture}.js` });
}

export async function runRow<Result extends Measurement>(
  runner: MeasurementRunner<Result>,
  report: Pick<RunReport<Result>, 'mode' | 'rows' | 'environment'> & { scenario?: CloudScenario },
  { slot, measureSlot }: { slot: Slot; measureSlot: MeasureSlot<Result> }
) {
  try {
    await runner.open();
    const diagnostic = isProfileMode(report.mode);
    const scenario = report.scenario ?? 'fixed';
    const profile = scenario === 'fixed' ? String(slot.points) : `${slot.points}-${scenario}`;
    const options = { profile: diagnostic ? report.mode : profile, readyTimeout: 90_000 };
    const measurePass = async (observeWebGPU: boolean) => {
      const { environment, result } = await runner.measure(
        { ...options, environment: report.environment, observeWebGPU },
        session => measureSlot(session, observeWebGPU, slot)
      );
      validateMeasurement(slot, result);
      report.environment ??= environment;
      return result;
    };
    const row: MeasurementRow<Result> = { ...slot, ...(await measurePass(false)) };
    if (diagnostic) {
      const observed = await measurePass(true);
      row.observed = observed.samples;
    }
    report.rows.push(row);
  } finally {
    await runner.close();
  }
}

function validateMeasurement(slot: Slot, result: object) {
  for (const field of ['side', 'round', 'comparison', 'points'] as const) {
    if (Object.hasOwn(result, field)) {
      const reported: unknown = Reflect.get(result, field);
      if (reported !== slot[field]) {
        throw new Error(`Measurement ${field} ${String(reported)} differs from the scheduled value ${slot[field]}.`);
      }
    }
  }
}

function describeSlot(mode: Mode, slot: Slot) {
  const comparison = slot.comparison ? `Comparison ${slot.comparison} · ` : '';
  const step = slot.round ? `Round ${slot.round}` : 'Diagnostic';
  const workload = isProfileMode(mode) ? workloadNames[mode] : `${slot.points} points`;
  return `${comparison}${step} · ${workload} · ${slot.side}`;
}

async function collect<Result extends Measurement>(
  report: RunReport<Result>,
  output: string,
  measureSlot: MeasureSlot<Result>
) {
  if (!/^AC( power)?$/iu.test(process.env.WEBGPU_TEST_POWER_STATE ?? '')) {
    throw new Error('Connect to power and set WEBGPU_TEST_POWER_STATE=AC before measuring.');
  }
  const builds = await resolveBuilds(report.mode);
  try {
    report.harnessHash = builds.harnessHash;
    if (builds.baseline) report.baseline = buildIdentity(builds.baseline, 'baseline');
    report.candidate = buildIdentity(builds.candidate, 'candidate');
    for (const slot of schedule(report.mode, report.scenario)) {
      await collectSlot(report, { slot, build: builds[slot.side], output, measureSlot });
    }
  } finally {
    await builds.cleanup();
  }
}

async function collectSlot<Result extends Measurement>(
  report: RunReport<Result>,
  {
    slot,
    build,
    output,
    measureSlot
  }: {
    slot: Slot;
    build?: { root: string };
    output: string;
    measureSlot: MeasureSlot<Result>;
  }
) {
  const label = describeSlot(report.mode, slot);
  console.log(label);
  try {
    if (!build) throw new Error(`Missing ${slot.side} build.`);
    await runRow(createRunner(build.root, report.mode), report, { slot, measureSlot });
    await writePerformanceCheckpoint(join(output, 'results.json'), report);
  } catch (cause) {
    throw new Error(`${label} · ${String(cause)}`, { cause });
  }
}

interface RunOptions {
  mode: Mode;
  prepared: boolean;
  scenario: CloudScenario;
}

const defaultOptions = { prepared: false, scenario: 'fixed' } as const;

async function run<Result extends Measurement, Outcome extends { exitCode: number }>(
  options: RunOptions,
  {
    measureSlot,
    summarize,
    format
  }: {
    measureSlot: MeasureSlot<Result>;
    summarize: (report: RunReport<Result>) => Outcome;
    format: (report: RunReport<Result> & Partial<Outcome>) => string;
  }
) {
  const id = new Date().toISOString().replaceAll(':', '-');
  const output = join(runs, id);
  const timing =
    'Color timestamps record when the CPU submits work to the GPU queue. These runs do not measure GPU completion or display presentation. Animation frame intervals only estimate display cadence.';
  const report: RunReport<Result> = { ...options, id, timing, rows: [] };
  let completed: Outcome | undefined;
  await mkdir(output, { recursive: true });
  try {
    await collect(report, output, measureSlot);
    completed = summarize(report);
  } catch (error) {
    Object.assign(report, { verdict: 'invalid', exitCode: 3, error: String(error) });
  }
  const finished = { ...report, ...completed } as RunReport<Result> & Partial<Outcome>;
  await writePerformanceCheckpoint(join(output, 'results.json'), finished);
  const markdown = [format(finished), timing, ''].join('\n');
  await writeFile(join(output, 'report.md'), markdown);
  console.log(markdown, '\n', output);
  process.exitCode = finished.exitCode;
}

function pairedRows<Result extends Measurement>(rows: readonly MeasurementRow<Result>[]) {
  return rows.map(row => {
    if (row.round === undefined) throw new Error('A paired measurement requires a round.');
    return { ...row, round: row.round };
  });
}

function pointCount(slot: Slot) {
  if (slot.points === undefined) throw new Error('A cloud workload requires a point count.');
  return slot.points;
}

async function runMode(options: RunOptions) {
  const { mode, prepared, scenario } = options;
  const measurePlayback: MeasureSlot<Awaited<ReturnType<typeof measure>>> = (session, _observed, slot) =>
    measure(session, { points: pointCount(slot), scenario, prepared, ...profileFor(mode) });
  switch (mode) {
    case 'labels':
      return run(options, {
        measureSlot: measureLabels,
        summarize: report => ({ exitCode: 0, summary: summarizeLabelPairs(pairedRows(report.rows)) }),
        format: report => formatLabels({ ...report, rows: pairedRows(report.rows) })
      });
    case 'scattered':
      return run(options, {
        measureSlot: (session, observed, slot) => measureScattered(session, observed, slot.side),
        summarize: report => ({ exitCode: 0, summary: summarizeScatteredPairs(pairedRows(report.rows)) }),
        format: formatScattered
      });
    case 'markers':
      return run(options, {
        measureSlot: (session, observed, slot) => measureMarkers(session, observed, slot.side),
        summarize: report => ({ exitCode: 0, summary: summarizeMarkerPairs(pairedRows(report.rows)) }),
        format: formatMarkers
      });
    case 'trajectories':
      return run(options, {
        measureSlot: measureTrajectories,
        summarize: report => ({ exitCode: 0, summary: summarizeTrajectoryPairs(pairedRows(report.rows)) }),
        format: formatTrajectories
      });
    case 'diagnose':
      return run(options, {
        measureSlot: (session, _observed, slot) => diagnose(session, pointCount(slot)),
        summarize: report => ({
          exitCode: 0,
          summary: summarizeDiagnostics(report.rows.map(row => ({ ...row, points: pointCount(row) })))
        }),
        format: formatDiagnostics
      });
    case 'calibrate':
      return run(options, {
        measureSlot: measurePlayback,
        summarize: evaluateCalibration,
        format: formatCalibrationReport
      });
    case 'quick':
    case 'verify':
    case 'reference':
      return run(options, { measureSlot: measurePlayback, summarize: evaluate, format: formatReport });
  }
}

function isPassingVerification(report: unknown, id: string): report is Record<string, unknown> & { mode: 'verify' } {
  return (
    isRecord(report) &&
    report.id === id &&
    report.mode === 'verify' &&
    (report.scenario === undefined || report.scenario === 'fixed') &&
    report.exitCode === 0 &&
    report.error === undefined &&
    isDigest(report.harnessHash)
  );
}

async function promoteRun(id: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z$/u.test(id)) throw new Error('Expected a verify run ID.');
  const report: unknown = JSON.parse(await readFile(join(runs, id, 'results.json'), 'utf8'));
  if (!isPassingVerification(report, id)) {
    throw new Error('Only a passing verify run can become a reference.');
  }
  const baseline = buildIdentity(report.baseline, 'baseline');
  const candidateHash = isRecord(report.candidate) ? report.candidate.hash : undefined;
  const { exitCode, verdict } = evaluate({
    mode: report.mode,
    rows: report.rows,
    baseline,
    candidate: typeof candidateHash === 'string' ? { hash: candidateHash } : undefined,
    prepared: Boolean(report.prepared)
  });
  if (exitCode !== 0 || verdict !== report.verdict) throw new Error('The saved measurements failed verification.');
  await promote(candidateHash, report.candidate);
  console.log('Approved reference', candidateHash);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseComparison(mode: ComparisonMode, flags: string[]): RunOptions | undefined {
  const prepared = flags.includes('--prepared');
  const scenarios = flags.filter(flag => flag !== '--prepared');
  if (flags.length !== scenarios.length + Number(prepared) || scenarios.length > 1) return undefined;
  const [scenario] = scenarios;
  if (scenario === undefined) return { mode, prepared, scenario: 'fixed' };
  if (scenario === '--variable') return { mode, prepared, scenario: 'variable' };
  if (scenario === '--alternating') return { mode, prepared, scenario: 'alternating' };
  return undefined;
}

function parseRunOptions([mode, ...flags]: string[]): RunOptions | undefined {
  if (mode === 'quick' || mode === 'verify' || mode === 'reference') return parseComparison(mode, flags);
  if (mode && flags.length === 0 && (mode === 'diagnose' || mode === 'calibrate' || isProfileMode(mode))) {
    return { mode, ...defaultOptions };
  }
  return undefined;
}

async function main(args: string[]) {
  if (args[0] === '--') args.shift();
  const [mode, id] = args;
  if (args.length === 2 && mode === 'promote' && id !== undefined) return promoteRun(id);
  if (args.length === 1 && mode === 'capture') return console.log('Captured baseline', (await capture()).hash);
  const options = parseRunOptions(args);
  if (options) return runMode(options);
  throw new Error(
    'Use capture, calibrate, diagnose, labels, scattered, markers, trajectories, quick|verify|reference [--prepared] [--variable|--alternating] or promote <verify-run-id>.'
  );
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 3;
  });
}
