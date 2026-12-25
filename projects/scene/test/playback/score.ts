// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  buildSides as sides,
  comparePairedLatency,
  comparePairedRates,
  pairRounds,
  summarizeSamples as summarizeTimes
} from '@internals/testing/performance';
import type { BuildSide } from '@internals/testing/performance';
import { cloudSizes, type CloudScenario } from '../fixtures/playback/cloud-sizes.ts';

export { summarizeTimes };

export const sizes = Object.freeze([1_000_000, 2_000_000] as const);
export const calibrationCount = 5;
export const slowdownMs = 1.5;

export function sizesFor(scenario: CloudScenario) {
  if (scenario === 'fixed') return sizes;
  cloudSizes(sizes[1], scenario);
  return [sizes[1]];
}

const interactions = ['camera', 'pick', 'seek', 'scrub'] as const;
type Interaction = (typeof interactions)[number];
export type InteractionCounts = Record<Interaction, number>;
type TimeSummary = ReturnType<typeof summarizeTimes>;
type Stream = 'cloud' | 'boxes';
const streamNames: readonly Stream[] = ['cloud', 'boxes'];

export interface Preparation {
  mode: string;
  durations: number[];
  published: number;
  canceled: number;
  fallback: number;
  attempts?: number;
  succeeded?: number;
  shorterPublished?: number;
}

export interface PlaybackRow extends Partial<Record<Interaction, number[]>> {
  side: BuildSide;
  round: number;
  comparison?: number;
  points: number;
  durationMs: number;
  refreshHz: number;
  cloud: unknown;
  boxes: unknown;
  preparation?: Preparation;
}

type CollectedRow = Omit<PlaybackRow, Stream> & Record<Stream, ReturnType<typeof collectStream>>;
type Profile = ReturnType<typeof profileFor>;
type RoundSummary = ReturnType<typeof summarizeRows>;
type SideSummary = ReturnType<typeof summarizeSide>;
type SizeSummary = ReturnType<typeof compareSize>;
type Comparison = DistributiveOmit<SizeSummary['comparisons'][number], 'verdict'> & {
  measuredVerdict?: string;
  verdict: string;
};
type DistributiveOmit<Value, Key extends keyof Value> = Value extends unknown ? Omit<Value, Key> : never;
type Selector = (summary: RoundSummary) => TimeSummary | undefined;
type LatencyMetric = Interaction | 'cloud' | 'boxes' | 'boxGap';

interface BuildHash {
  hash?: string;
}

interface ScoringInput {
  mode: string;
  rows: unknown;
  baseline?: BuildHash;
  candidate?: BuildHash;
  prepared?: boolean;
  scenario?: CloudScenario;
}

interface ComparisonReport {
  mode: string;
  verdict?: string;
  exitCode?: number;
  error?: string | Error;
  baseline?: BuildHash;
  candidate?: BuildHash;
  harnessHash?: string;
  scenario?: CloudScenario;
  calibration?: boolean;
  measuredVerdict?: string;
  environment?: { browser?: { version: string }; host?: { cpu: string }; refreshHz?: number; powerState?: string };
  metrics?: (Omit<SizeSummary, 'comparisons'> & { comparisons: Comparison[] })[];
}

const streamRates = { cloud: 10, boxes: 30 };
const capacityFloor = 99;
const onTimeTarget = 99.9;
const missThreshold = 0.1;
const latencyThresholdMs = 1;
const latencyThresholdPercent = 5;
const clockToleranceMs = 0.001;
type LatencyTarget = readonly [LatencyMetric, string, number, Selector];
const latencyTargets: readonly LatencyTarget[] = [
  ['cloud', 'Cloud submission', 12, summary => summary.cloud.latency],
  ['boxes', 'Box submission', 12, summary => summary.boxes.latency],
  ['boxGap', 'Box submission gap', 38, summary => summary.boxes.gap],
  ['camera', 'Camera', 16.7, summary => summary.camera],
  ['pick', 'Pick', 33, summary => summary.pick],
  ['seek', 'Seek', 33, summary => summary.seek],
  ['scrub', 'Scrub', 33, summary => summary.scrub]
];

function validate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new TypeError(message);
}

export function profileFor(mode: string) {
  validate(['quick', 'verify', 'reference', 'calibrate'].includes(mode), `Invalid performance mode ${mode}`);
  const quick = mode === 'quick';
  return {
    rounds: quick ? 1 : 3,
    durationMs: quick ? 8_000 : 30_000,
    warmupMs: quick ? 2_000 : 5_000,
    samples: quick ? { camera: 5, pick: 5, seek: 4, scrub: 2 } : { camera: 300, pick: 300, seek: 200, scrub: 200 }
  };
}

function isFiniteNonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && [...(value as unknown[])].every(isFiniteNonnegative);
}

function readPreparationCounts(data: Preparation) {
  const { published, canceled, fallback, attempts = data.durations.length, succeeded = published + canceled } = data;
  return { published, canceled, fallback, attempts, succeeded, shorterPublished: data.shorterPublished ?? 0 };
}

function readValidatedPreparation(data: unknown, message: string) {
  validate(isRecord(data) && isNumberArray(data.durations), message);
  const { durations, published, canceled, fallback, attempts = durations.length, succeeded, shorterPublished } = data;
  validate(isFiniteNonnegative(published) && isFiniteNonnegative(canceled), message);
  const successful = succeeded === undefined ? published + canceled : succeeded;
  validate(isFiniteNonnegative(fallback) && isFiniteNonnegative(successful), message);
  const shorter = shorterPublished ?? 0;
  validate(
    [published, canceled, fallback, attempts, successful, shorter].every(
      count => isFiniteNonnegative(count) && Number.isSafeInteger(count)
    ),
    message
  );
  validate(attempts === durations.length && successful === published + canceled && successful <= attempts, message);
  validate(typeof shorter === 'number' && shorter <= published, message);
  return { mode: data.mode, published, fallback, attempts, successful, shorter };
}

type RowContext = { label: string; scenario: CloudScenario; prepared: boolean };

function validatePreparation(
  row: Record<string, unknown>,
  durationMs: number,
  { prepared, scenario, label }: RowContext
) {
  const message = `Invalid preparation data for ${label}`;
  if (!prepared) return validate(row.preparation === undefined, message);
  const { mode, published, fallback, attempts, successful, shorter } = readValidatedPreparation(
    row.preparation,
    message
  );
  if (mode === 'synchronous') {
    return validate(row.side === 'baseline' && attempts === 0 && fallback === 0, message);
  }
  validate(mode === 'prepared' && published > 0, message);
  validatePreparationCoverage(row.cloud, { published, fallback, successful, attempts }, { durationMs, message });
  if (row.side === 'candidate' || scenario === 'fixed') validate(successful === attempts, message);
  if (row.side === 'candidate' && scenario !== 'fixed') {
    validate(shorter > 0, `No prepared shorter clouds were published for ${label}.`);
  }
}

function validatePreparationCoverage(
  cloud: unknown,
  {
    published,
    fallback,
    successful,
    attempts
  }: Pick<ReturnType<typeof readValidatedPreparation>, 'published' | 'fallback' | 'successful' | 'attempts'>,
  { durationMs, message }: { durationMs: number; message: string }
) {
  const scheduled = (durationMs * streamRates.cloud) / 1000;
  validate(
    Array.isArray(cloud) &&
      published + fallback >= cloud.length &&
      Math.max(attempts, successful + fallback) <= scheduled,
    message
  );
}

function validateRowIdentity(row: Record<string, unknown>, profile: Profile, expectedSizes: readonly number[]) {
  const { side, round, points, durationMs, refreshHz } = row;
  const label = `${side} ${points} points round ${round}`;
  const sideValid = side === 'baseline' || side === 'candidate';
  const sizeValid = typeof points === 'number' && expectedSizes.includes(points);
  validate(sideValid && sizeValid, `Invalid row ${label}`);
  validate(
    typeof round === 'number' && Number.isInteger(round) && round >= 1 && round <= profile.rounds,
    `Invalid round for ${label}`
  );
  validate(durationMs === profile.durationMs, `Invalid durationMs for ${label}`);
  validate(isFiniteNonnegative(refreshHz) && refreshHz > 0, `Invalid refreshHz for ${label}`);
  return { label, points, durationMs };
}

function validateRows(
  rows: unknown,
  profile: Profile,
  {
    prepared = false,
    scenario = 'fixed',
    expectedSizes = sizesFor(scenario)
  }: {
    prepared?: boolean;
    scenario?: CloudScenario;
    expectedSizes?: readonly number[];
  } = {}
): asserts rows is PlaybackRow[] {
  validate(
    Array.isArray(rows) && rows.length === expectedSizes.length * sides.length * profile.rounds,
    'Invalid row count'
  );
  const seen = new Set();
  for (const item of rows as unknown[]) {
    const row = isRecord(item) ? item : {};
    const { label, durationMs } = validateRowIdentity(row, profile, expectedSizes);
    validate(!seen.has(label), `Duplicate row ${label}`);
    validatePreparation(row, durationMs, { prepared, scenario, label });
    seen.add(label);
    validateInteractions(row, label, profile);
  }
}

function validateInteractions(row: Record<string, unknown>, label: string, profile: Profile) {
  interactions.forEach(metric => {
    const samples = row[metric];
    const valid =
      row.points === sizes[0]
        ? isNumberArray(samples) && samples.length === profile.samples[metric]
        : samples === undefined;
    validate(valid, `Invalid ${metric} samples for ${label}`);
  });
}

function validateObservation(
  observation: unknown,
  { previousGeneration, previousElapsed }: { previousGeneration: number; previousElapsed: number },
  { scheduled, hz, label }: { scheduled: number; hz: number; label: string }
): asserts observation is [number, number] {
  validate(Array.isArray(observation) && observation.length === 2, `Invalid submission tuple for ${label}`);
  const [generation, elapsed] = observation as unknown[];
  validate(
    typeof generation === 'number' &&
      Number.isInteger(generation) &&
      generation > previousGeneration &&
      generation <= scheduled,
    `Invalid generation for ${label}`
  );
  validate(isFiniteNonnegative(elapsed) && elapsed >= previousElapsed, `Invalid submission time for ${label}`);
  validate(elapsed + clockToleranceMs >= (generation * 1000) / hz, `Submission before schedule for ${label}`);
}

function collectStream(row: PlaybackRow, stream: Stream) {
  const { side, points, round, durationMs } = row;
  const label = `${side} ${points} points round ${round} ${stream}`;
  const observations = row[stream];
  validate(Array.isArray(observations), `Missing submissions for ${label}`);
  const hz = streamRates[stream];
  const period = 1000 / hz;
  const scheduled = (durationMs * hz) / 1000;
  const latency = [];
  const gap = [];
  const coincident: number[] = [];
  const isolated: number[] = [];
  let late = 0;
  let previousGeneration = 0;
  let previousElapsed = 0;
  let firstElapsed = period;

  for (const observation of observations as unknown[]) {
    validateObservation(observation, { previousGeneration, previousElapsed }, { scheduled, hz, label });
    const [generation, elapsed] = observation;
    const delay = Math.max(0, elapsed - (generation * 1000) / hz);
    if (delay > period + clockToleranceMs) late++;
    if (previousGeneration > 0) gap.push(elapsed - previousElapsed);
    else firstElapsed = elapsed;
    latency.push(delay);
    if (stream === 'boxes')
      (generation % (streamRates.boxes / streamRates.cloud) === 0 ? coincident : isolated).push(delay);
    previousGeneration = generation;
    previousElapsed = elapsed;
  }

  const skipped = scheduled - observations.length;
  const longestStallMs = Math.max(
    firstElapsed - period,
    ...gap,
    durationMs + period - (previousGeneration ? previousElapsed : period)
  );
  return { scheduled, skipped, late, latency, gap, coincident, isolated, longestStallMs };
}

function summarizeStream(streams: CollectedRow['cloud'][]) {
  const sum = (key: 'scheduled' | 'skipped' | 'late') => streams.reduce((total, stream) => total + stream[key], 0);
  const time = (key: 'latency' | 'gap') => summarizeTimes(streams.flatMap(stream => stream[key]));
  const scheduled = sum('scheduled');
  const skipped = sum('skipped');
  const late = sum('late');
  const missed = skipped + late;
  const missedPercent = (missed / scheduled) * 100;
  return {
    scheduled,
    skipped,
    late,
    missed,
    missedPercent,
    onTimePercent: 100 - missedPercent,
    latency: time('latency'),
    gap: time('gap'),
    longestStallMs: Math.max(...streams.map(stream => stream.longestStallMs))
  };
}

export function validateStreamRun(row: PlaybackRow, scenario: CloudScenario, prepared: boolean) {
  const profile = profileFor('quick');
  const data = { ...row };
  const { label, durationMs } = validateRowIdentity(data, profile, sizesFor(scenario));
  validateInteractions(data, label, profile);
  validatePreparation(data, durationMs, { label, prepared, scenario });
  for (const stream of streamNames) {
    const { onTimePercent } = summarizeStream([collectStream(row, stream)]);
    validate(
      onTimePercent >= capacityFloor,
      `${label}: ${stream} reached ${onTimePercent}% on time, below ${capacityFloor}%.`
    );
  }
}

function summarizeRows(rows: CollectedRow[]) {
  const boxes = rows.map(row => row.boxes);
  const summary = {
    cloud: summarizeStream(rows.map(row => row.cloud)),
    boxes: {
      ...summarizeStream(boxes),
      coincident: summarizeTimes(boxes.flatMap(row => row.coincident)),
      isolated: summarizeTimes(boxes.flatMap(row => row.isolated))
    }
  };
  const preparation = rows.flatMap(row => row.preparation ?? []);
  const first = preparation[0];
  const optional: Partial<Record<Interaction, TimeSummary>> = {};
  for (const metric of interactions) {
    if (rows[0]?.[metric]) optional[metric] = summarizeTimes(rows.flatMap(row => row[metric] ?? []));
  }
  return {
    ...summary,
    ...(first && { preparation: summarizePreparation(first.mode, preparation) }),
    ...optional
  };
}

function summarizePreparation(mode: string, rows: Preparation[]) {
  const counts = rows.map(readPreparationCounts);
  const total = (key: keyof ReturnType<typeof readPreparationCounts>) => counts.reduce((sum, row) => sum + row[key], 0);
  return {
    mode,
    published: total('published'),
    canceled: total('canceled'),
    fallback: total('fallback'),
    attempts: total('attempts'),
    succeeded: total('succeeded'),
    shorterPublished: total('shorterPublished'),
    duration: summarizeTimes(rows.flatMap(row => row.durations))
  };
}

function summarizeSide(rows: PlaybackRow[]) {
  const collected = rows
    .toSorted((left, right) => left.round - right.round)
    .map(row => ({ ...row, cloud: collectStream(row, 'cloud'), boxes: collectStream(row, 'boxes') }));
  return {
    ...summarizeRows(collected),
    rounds: collected.map(row => ({ round: row.round, refreshHz: row.refreshHz, ...summarizeRows([row]) }))
  };
}

type PairedRounds = ReturnType<typeof pairRounds<SideSummary['rounds'][number] & { side: BuildSide }>>;

function roundPairs(baseline: SideSummary, candidate: SideSummary): PairedRounds {
  return pairRounds(
    sides.flatMap(side => {
      const summary = side === 'baseline' ? baseline : candidate;
      return summary.rounds.map(round => ({ ...round, side }));
    })
  );
}

function compareLatency([metric, label, , select]: LatencyTarget, rounds: PairedRounds, advisory: boolean) {
  const pairs = rounds.map(({ round, baseline, candidate }) => ({
    round,
    baseline: select(baseline)?.p95 ?? null,
    candidate: select(candidate)?.p95 ?? null
  }));
  return {
    metric,
    label,
    ...comparePairedLatency(pairs, { absolute: latencyThresholdMs, percent: latencyThresholdPercent }, advisory)
  };
}

function compareMisses(stream: Stream, pooled: Record<BuildSide, SideSummary>, rounds: PairedRounds) {
  const metric = `${stream}Misses`;
  const label = stream === 'cloud' ? 'Cloud misses' : 'Box misses';
  const pairs = rounds.map(({ round, baseline, candidate }) => ({
    round,
    baseline: baseline[stream].missedPercent,
    candidate: candidate[stream].missedPercent
  }));
  const delta = pooled.candidate[stream].missedPercent - pooled.baseline[stream].missedPercent;
  return { metric, label, ...comparePairedRates(pairs, delta, missThreshold) };
}

function checkTarget(
  { metric, label, threshold, unit }: { metric: string; label: string; threshold: number; unit: string },
  baseline: number | null,
  candidate: number | null
) {
  const meets = (value: number | null) => value !== null && (unit === '%' ? value >= threshold : value <= threshold);
  return {
    metric,
    label,
    threshold,
    unit,
    baseline: { value: baseline, met: meets(baseline) },
    candidate: { value: candidate, met: meets(candidate) }
  };
}

function checkCapacity(stream: Stream, rounds: PairedRounds) {
  return rounds
    .map(({ round, baseline, candidate }) => ({
      stream,
      round,
      baseline: baseline[stream].onTimePercent,
      candidate: candidate[stream].onTimePercent
    }))
    .filter(pair => pair.candidate < capacityFloor);
}

function compareSize(rows: PlaybackRow[], points: number, provisional: boolean) {
  const selected = rows.filter(row => row.points === points);
  const baseline = summarizeSide(selected.filter(row => row.side === 'baseline'));
  const candidate = summarizeSide(selected.filter(row => row.side === 'candidate'));
  const rounds = roundPairs(baseline, candidate);
  const timingTargets = latencyTargets.filter(([, , , select]) => select(baseline));
  const targets = [
    ...streamNames.map(stream =>
      checkTarget(
        {
          metric: `${stream}OnTime`,
          label: `${stream === 'cloud' ? 'Cloud' : 'Box'} on-time`,
          threshold: onTimeTarget,
          unit: '%'
        },
        baseline[stream].onTimePercent,
        candidate[stream].onTimePercent
      )
    ),
    ...timingTargets.map(([metric, label, threshold, select]) =>
      checkTarget(
        { metric, label, threshold, unit: ' ms' },
        select(baseline)?.p95 ?? null,
        select(candidate)?.p95 ?? null
      )
    )
  ];
  const comparisons = [
    ...streamNames.map(stream => compareMisses(stream, { baseline, candidate }, rounds)),
    ...timingTargets.map(target => compareLatency(target, rounds, provisional && isInteraction(target[0])))
  ];
  const capacityFailures = streamNames.flatMap(stream => checkCapacity(stream, rounds));
  return { points, baseline, candidate, targets, comparisons, capacityFailures };
}

function assessMeasurements(metrics: SizeSummary[]) {
  const failures = metrics.flatMap(size => size.capacityFailures);
  const statuses = new Set(metrics.flatMap(size => size.comparisons.map(item => item.verdict)));
  if (statuses.has('regression') || failures.some(pair => pair.baseline >= capacityFloor)) return 'regression';
  if (statuses.has('inconclusive') || failures.length > 0) return 'inconclusive';
  return statuses.has('improved') ? 'improved' : 'pass';
}

function labelCalibrationFindings(comparisons: SizeSummary['comparisons']): Comparison[] {
  return comparisons.map(comparison => {
    const measuredVerdict = comparison.verdict;
    return ['stable', 'advisory'].includes(measuredVerdict)
      ? comparison
      : { ...comparison, measuredVerdict, verdict: 'noise' };
  });
}

function hasMatchingBuilds(baseline?: BuildHash, candidate?: BuildHash) {
  return typeof baseline?.hash === 'string' && baseline.hash.length > 0 && baseline.hash === candidate?.hash;
}

function isInteraction(metric: LatencyMetric): metric is Interaction {
  return interactions.some(interaction => interaction === metric);
}

function scoreCalibrationComparison(rows: unknown, comparison: number, profile: Profile) {
  validateRows(rows, profile, { expectedSizes: [sizes[0]] });
  const baseline = summarizeSide(rows.filter(row => row.side === 'baseline'));
  const candidateRows = rows.filter(row => row.side === 'candidate');
  const candidate = summarizeSide(candidateRows);
  const slowed = summarizeSide(
    candidateRows.map(row => {
      const copy = { ...row };
      for (const metric of interactions) copy[metric] = row[metric]?.map(value => value + slowdownMs);
      return copy;
    })
  );
  const targets = latencyTargets.filter(([metric]) => isInteraction(metric));
  const observed = roundPairs(baseline, candidate);
  const slowdown = roundPairs(baseline, slowed);
  return targets.map(target => ({
    comparison,
    metric: target[0],
    observed: compareLatency(target, observed, false),
    slowdown: compareLatency(target, slowdown, false)
  }));
}

type CalibrationControl = { metric: string; observed: { verdict: string }; slowdown: { verdict: string } };

export function summarizeCalibration(controls: readonly CalibrationControl[]) {
  return interactions.map(metric => {
    const comparisons = controls.filter(control => control.metric === metric);
    const stable = comparisons.filter(control => control.observed.verdict === 'stable').length;
    const detected = comparisons.filter(control => control.slowdown.verdict === 'regression').length;
    const pass = stable === calibrationCount && detected === calibrationCount;
    return { metric, stable, detected, verdict: pass ? 'pass' : 'inconclusive' };
  });
}

export function evaluateCalibration({ rows, baseline, candidate }: Omit<ScoringInput, 'mode'>) {
  validate(hasMatchingBuilds(baseline, candidate), 'Calibration requires identical build hashes');
  validate(Array.isArray(rows), 'Invalid calibration rows');
  const groups = Map.groupBy(rows as unknown[], row => (isRecord(row) ? row.comparison : undefined));
  validate(groups.size === calibrationCount, 'Invalid calibration comparison count');
  const profile = profileFor('calibrate');
  const controls = Array.from({ length: calibrationCount }, (_, index) => {
    const comparison = index + 1;
    return scoreCalibrationComparison(groups.get(comparison), comparison, profile);
  }).flat();
  const summary = summarizeCalibration(controls);
  const pass = summary.every(result => result.verdict === 'pass');
  return { verdict: pass ? 'pass' : 'inconclusive', exitCode: pass ? 0 : 2, controls, summary };
}

export function evaluate({ mode, rows, baseline, candidate, prepared = false, scenario = 'fixed' }: ScoringInput) {
  validate(mode !== 'calibrate', `Invalid performance mode ${mode}`);
  validateRows(rows, profileFor(mode), { prepared, scenario });
  if (prepared) {
    validate(
      new Set(rows.filter(row => row.side === 'baseline').map(row => row.preparation?.mode)).size === 1,
      'Inconsistent baseline preparation modes'
    );
  }
  const provisional = mode === 'quick';
  const calibration = hasMatchingBuilds(baseline, candidate);
  const measurements = sizesFor(scenario).map(points => compareSize(rows, points, provisional));
  const measuredVerdict = assessMeasurements(measurements);
  const metrics = calibration
    ? measurements.map(size => ({ ...size, comparisons: labelCalibrationFindings(size.comparisons) }))
    : measurements;
  const evidence = { provisional, calibration, measuredVerdict, metrics };
  if (provisional) {
    const exitCode = ['regression', 'inconclusive'].includes(measuredVerdict) ? 2 : 0;
    return { verdict: 'provisional', exitCode, ...evidence };
  }
  if (calibration && measuredVerdict !== 'pass') return { verdict: 'inconclusive', exitCode: 2, ...evidence };
  const exitCode = { regression: 1, inconclusive: 2, improved: 0, pass: 0 }[measuredVerdict];
  return { verdict: measuredVerdict, exitCode, ...evidence };
}

function number(value: number | null | undefined, digits = 2) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function formatTarget({ label, threshold, unit, baseline, candidate }: ReturnType<typeof checkTarget>) {
  const cell = ({ value, met }: { value: number | null; met: boolean }) =>
    `${number(value, unit === '%' ? 3 : 2)}${unit} (${met ? 'met' : 'missed'})`;
  return `| ${label} | ${unit === '%' ? '≥' : '≤'} ${threshold}${unit} | ${cell(baseline)} | ${cell(candidate)} |`;
}

function formatTiming(label: string, summary: TimeSummary) {
  return `| ${label} | ${summary.count} | ${(['p50', 'p95', 'p99', 'max'] as const).map(metric => number(summary[metric])).join(' | ')} |`;
}

function formatStreams(size: Pick<SizeSummary, 'baseline' | 'candidate'>) {
  return sides.flatMap(side =>
    streamNames.map(stream => {
      const { scheduled, late, skipped, longestStallMs } = size[side][stream];
      const rounds = size[side].rounds.map(round => number(round[stream].onTimePercent, 3)).join(', ');
      return `| ${side} ${stream} | ${scheduled} | ${late} | ${skipped} | ${rounds} | ${number(longestStallMs)} |`;
    })
  );
}

function formatComparison(comparison: Comparison, provisional: boolean) {
  const { metric, label, pairs, verdict, measuredVerdict } = comparison;
  const medianDelta = 'medianDelta' in comparison ? comparison.medianDelta : undefined;
  const unit = metric.endsWith('Misses') ? 'pp' : 'ms';
  const deltas = pairs.map(pair => number(pair.delta, 3)).join(', ');
  const provisionalFindings: Record<string, string> = {
    regression: 'potential regression',
    improved: 'potential improvement'
  };
  const finding = measuredVerdict
    ? `calibration noise (measured ${measuredVerdict})`
    : (provisional && provisionalFindings[verdict]) || verdict;
  return `| ${label} | ${deltas} | ${number(medianDelta, 3)} ${unit} | ${finding} |`;
}

function formatRefresh({ rounds }: SideSummary) {
  return rounds.map(({ round, refreshHz }) => `round ${round} ${number(refreshHz)} Hz`).join(', ');
}

function formatPreparation(size: Pick<SizeSummary, 'baseline' | 'candidate' | 'points'>) {
  if (!size.candidate.preparation) return [];
  return [
    'The player prepares one cloud 50 ms before release when supported. Preparation runs on the playback clock. Extra bytes describe one spare XYZ and RGBA snapshot, excluding object overhead.',
    '',
    '| Build | Mode | Attempts | Successes | Prepared publishes | Shorter publishes | Canceled | Fallback | Attempt p95 (ms) | Extra snapshot bytes |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...sides.map(side => {
      const preparation = size[side].preparation;
      validate(preparation, `Missing ${side} preparation summary`);
      const { mode, attempts, succeeded, published, shorterPublished, canceled, fallback, duration } = preparation;
      const bytes = succeeded > 0 ? size.points * 16 : 0;
      return `| ${side} | ${mode} | ${attempts} | ${succeeded} | ${published} | ${shorterPublished} | ${canceled} | ${fallback} | ${number(duration.p95)} | ${bytes.toLocaleString('en-US')} |`;
    }),
    ''
  ];
}

function formatSize(size: NonNullable<ComparisonReport['metrics']>[number], provisional: boolean) {
  const timings = sides.flatMap(side => [
    ...latencyTargets.flatMap(([, label, , select]) => {
      const summary = select(size[side]);
      return summary ? [formatTiming(`${side} ${label}`, summary)] : [];
    }),
    formatTiming(`${side} Cloud-coincident boxes`, size[side].boxes.coincident),
    formatTiming(`${side} Isolated boxes`, size[side].boxes.isolated)
  ]);
  return [
    `## ${size.points.toLocaleString('en-US')} points`,
    '',
    `Refresh by round. Baseline ${formatRefresh(size.baseline)} · Candidate ${formatRefresh(size.candidate)}.`,
    '',
    ...formatPreparation(size),
    '| Target metric | Target | Baseline | Candidate |',
    '| --- | ---: | ---: | ---: |',
    ...size.targets.map(formatTarget),
    '',
    '| Stream | Scheduled | Late | Skipped | On time by round (%) | Longest stall (ms) |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...formatStreams(size),
    '',
    '| Timing (ms) | Samples | p50 | p95 | p99 | max |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...timings,
    '',
    '| Paired metric | Round deltas | Median delta | Finding |',
    '| --- | ---: | ---: | --- |',
    ...size.comparisons.map(comparison => formatComparison(comparison, provisional)),
    ''
  ];
}

function formatCalibration({ calibration, measuredVerdict, exitCode }: ComparisonReport) {
  if (!calibration) return [];
  const assessment = `Calibration used the same build on both sides. Measured outcome **${measuredVerdict}**.`;
  if (measuredVerdict === 'pass') return ['', assessment];
  const action = exitCode === 2 ? ' Repeat calibration under stable conditions.' : '';
  return ['', `${assessment} Observed changes reflect measurement noise.${action}`];
}

function formatCloudSizes(scenario?: CloudScenario) {
  if (!scenario || scenario === 'fixed') return [];
  const cycle = cloudSizes(sizes[1], scenario).map(count => count.toLocaleString('en-US'));
  return ['', `The ${scenario} workload cycles through ${cycle.join(', ')} active points.`];
}

export function formatReport(report: ComparisonReport) {
  const { mode, verdict, exitCode, metrics = [], error } = report;
  const quick = mode === 'quick';
  const { samples } = profileFor(mode);
  return [
    '# Scene performance comparison',
    '',
    `**${verdict}** in ${mode} mode (exit ${exitCode}).`,
    ...formatCloudSizes(report.scenario),
    ...(error ? ['', error instanceof Error ? error.message : error] : []),
    ...formatCalibration(report),
    ...(quick
      ? ['', 'Quick interaction timings are advisory. Run verify to assess their timing across paired rounds.']
      : []),
    '',
    ...formatBuilds(report),
    ...(metrics.some(size => size.points === sizes[0])
      ? [
          `At one million points each build runs ${samples.camera} camera moves, ${samples.pick} picks, ${samples.seek} seeks and ${samples.scrub} scrub bursts per round.`
        ]
      : []),
    '',
    formatEnvironment(report.environment),
    '',
    `The per-round capacity floor is ${capacityFloor}% on time. Misses include skipped generations and submissions over one period late. Timing targets use pooled samples. Paired comparisons use each round’s p95 and a material change over ${latencyThresholdMs} ms and ${latencyThresholdPercent}%, or a missed-rate change of at least ${missThreshold} percentage points across rounds.`,
    '',
    ...metrics.flatMap(size => formatSize(size, quick))
  ].join('\n');
}

function formatBuilds({ baseline, candidate, harnessHash }: ComparisonReport) {
  return [
    `Baseline \`${baseline?.hash ?? 'unknown'}\` · Candidate \`${candidate?.hash ?? 'unknown'}\``,
    `Browser workload \`${harnessHash ?? 'unknown'}\`.`
  ];
}

function formatEnvironment({ browser, host, refreshHz, powerState = 'unknown' }: ComparisonReport['environment'] = {}) {
  return `${browser?.version ?? 'Unknown browser'} · ${host?.cpu ?? 'Unknown CPU'} · ${refreshHz ?? 'Unknown'} Hz · Power ${powerState}`;
}
