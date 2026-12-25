// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { summarizeSamples as summarizeTimes } from '@internals/testing/performance';
import { cloudSizes } from './cloud-sizes.js';

export { summarizeTimes };

export const sizes = Object.freeze([1_000_000, 2_000_000]);
export const calibrationCount = 5;
export const slowdownMs = 1.5;

export function sizesFor(scenario) {
  if (scenario === 'fixed') return sizes;
  cloudSizes(sizes[1], scenario);
  return [sizes[1]];
}

const sides = ['baseline', 'candidate'];
const interactions = ['camera', 'pick', 'seek', 'scrub'];
const streamRates = { cloud: 10, boxes: 30 };
const capacityFloor = 99;
const onTimeTarget = 99.9;
const missThreshold = 0.1;
const latencyThresholdMs = 1;
const latencyThresholdPercent = 5;
const clockToleranceMs = 0.001;
const latencyTargets = [
  ['cloud', 'Cloud submission', 12, summary => summary.cloud.latency],
  ['boxes', 'Box submission', 12, summary => summary.boxes.latency],
  ['boxGap', 'Box submission gap', 38, summary => summary.boxes.gap],
  ['camera', 'Camera', 16.7, summary => summary.camera],
  ['pick', 'Pick', 33, summary => summary.pick],
  ['seek', 'Seek', 33, summary => summary.seek],
  ['scrub', 'Scrub', 33, summary => summary.scrub]
];

function validate(condition, message) {
  if (!condition) throw new TypeError(message);
}

export function profileFor(mode) {
  validate(['quick', 'verify', 'reference', 'calibrate'].includes(mode), `Invalid performance mode ${mode}`);
  const quick = mode === 'quick';
  return {
    rounds: quick ? 1 : 3,
    durationMs: quick ? 8_000 : 30_000,
    warmupMs: quick ? 2_000 : 5_000,
    samples: quick ? { camera: 5, pick: 5, seek: 4, scrub: 2 } : { camera: 300, pick: 300, seek: 200, scrub: 200 }
  };
}

function isFiniteNonnegative(value) {
  return Number.isFinite(value) && value >= 0;
}

function readPreparationCounts(data) {
  const { published, canceled, fallback, attempts = data.durations.length, succeeded = published + canceled } = data;
  return { published, canceled, fallback, attempts, succeeded, shorterPublished: data.shorterPublished ?? 0 };
}

function validatePreparation(row, expected, scenario, label) {
  const data = row.preparation;
  const message = `Invalid preparation data for ${label}`;
  if (!expected) return validate(data === undefined, message);
  validate(data && Array.isArray(data.durations) && data.durations.every(isFiniteNonnegative), message);
  const counts = readPreparationCounts(data);
  validate(
    Object.values(counts).every(count => Number.isSafeInteger(count) && count >= 0),
    message
  );
  const { attempts, succeeded, published, canceled, fallback, shorterPublished } = counts;
  validate(attempts === data.durations.length && succeeded === published + canceled && succeeded <= attempts, message);
  validate(shorterPublished <= published, message);
  if (data.mode === 'synchronous') {
    return validate(row.side === 'baseline' && attempts === 0 && fallback === 0, message);
  }
  const scheduled = (row.durationMs * streamRates.cloud) / 1000;
  validate(data.mode === 'prepared' && published > 0, message);
  validate(published + fallback >= row.cloud.length && Math.max(attempts, succeeded + fallback) <= scheduled, message);
  if (row.side === 'candidate' || scenario === 'fixed') validate(succeeded === attempts, message);
  if (row.side === 'candidate' && scenario !== 'fixed') {
    validate(shorterPublished > 0, `No prepared shorter clouds were published for ${label}.`);
  }
}

function validateRows(
  rows,
  profile,
  { prepared = false, scenario = 'fixed', expectedSizes = sizesFor(scenario) } = {}
) {
  validate(
    Array.isArray(rows) && rows.length === expectedSizes.length * sides.length * profile.rounds,
    'Invalid row count'
  );
  const seen = new Set();
  for (const row of rows) {
    const { side, round, points, durationMs, refreshHz } = row ?? {};
    const label = `${side} ${points} points round ${round}`;
    validate(sides.includes(side) && expectedSizes.includes(points), `Invalid row ${label}`);
    validate(Number.isInteger(round) && round >= 1 && round <= profile.rounds, `Invalid round for ${label}`);
    validate(!seen.has(label), `Duplicate row ${label}`);
    validate(durationMs === profile.durationMs, `Invalid durationMs for ${label}`);
    validate(Number.isFinite(refreshHz) && refreshHz > 0, `Invalid refreshHz for ${label}`);
    validatePreparation(row, prepared, scenario, label);
    seen.add(label);
    interactions.forEach(metric => {
      const samples = row[metric];
      const valid =
        points === sizes[0]
          ? Array.isArray(samples) &&
            samples.length === profile.samples[metric] &&
            [...samples].every(isFiniteNonnegative)
          : samples === undefined;
      validate(valid, `Invalid ${metric} samples for ${label}`);
    });
  }
}

function validateObservation(observation, previousGeneration, previousElapsed, scheduled, hz, label) {
  validate(Array.isArray(observation) && observation.length === 2, `Invalid submission tuple for ${label}`);
  const [generation, elapsed] = observation;
  validate(
    Number.isInteger(generation) && generation > previousGeneration && generation <= scheduled,
    `Invalid generation for ${label}`
  );
  validate(isFiniteNonnegative(elapsed) && elapsed >= previousElapsed, `Invalid submission time for ${label}`);
  validate(elapsed + clockToleranceMs >= (generation * 1000) / hz, `Submission before schedule for ${label}`);
}

function collectStream(row, stream) {
  const { side, points, round, durationMs } = row;
  const label = `${side} ${points} points round ${round} ${stream}`;
  const observations = row[stream];
  validate(Array.isArray(observations), `Missing submissions for ${label}`);
  const hz = streamRates[stream];
  const period = 1000 / hz;
  const scheduled = (durationMs * hz) / 1000;
  const latency = [];
  const gap = [];
  const coincident = [];
  const isolated = [];
  let late = 0;
  let previousGeneration = 0;
  let previousElapsed = 0;

  for (const observation of observations) {
    validateObservation(observation, previousGeneration, previousElapsed, scheduled, hz, label);
    const [generation, elapsed] = observation;
    const delay = Math.max(0, elapsed - (generation * 1000) / hz);
    if (delay > period + clockToleranceMs) late++;
    if (previousGeneration > 0) gap.push(elapsed - previousElapsed);
    latency.push(delay);
    if (stream === 'boxes')
      (generation % (streamRates.boxes / streamRates.cloud) === 0 ? coincident : isolated).push(delay);
    previousGeneration = generation;
    previousElapsed = elapsed;
  }

  const skipped = scheduled - observations.length;
  const longestStallMs = Math.max(
    (observations[0]?.[1] ?? period) - period,
    ...gap,
    durationMs + period - (observations.at(-1)?.[1] ?? period)
  );
  return { scheduled, skipped, late, latency, gap, coincident, isolated, longestStallMs };
}

function summarizeStream(streams, includeCoincidence) {
  const sum = key => streams.reduce((total, stream) => total + stream[key], 0);
  const time = key => summarizeTimes(streams.flatMap(stream => stream[key]));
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
    longestStallMs: Math.max(...streams.map(stream => stream.longestStallMs)),
    ...(includeCoincidence && { coincident: time('coincident'), isolated: time('isolated') })
  };
}

function summarizeRows(rows) {
  const summary = {
    cloud: summarizeStream(
      rows.map(row => row.cloud),
      false
    ),
    boxes: summarizeStream(
      rows.map(row => row.boxes),
      true
    )
  };
  if (rows[0].preparation) {
    const mode = rows[0].preparation.mode;
    const counts = rows.map(row => readPreparationCounts(row.preparation));
    const totals = Object.fromEntries(
      Object.keys(counts[0]).map(key => [key, counts.reduce((total, row) => total + row[key], 0)])
    );
    summary.preparation = {
      mode,
      ...totals,
      duration: summarizeTimes(rows.flatMap(row => row.preparation.durations))
    };
  }
  for (const metric of interactions) {
    if (rows[0][metric]) summary[metric] = summarizeTimes(rows.flatMap(row => row[metric]));
  }
  return summary;
}

function summarizeSide(rows) {
  const collected = rows
    .toSorted((left, right) => left.round - right.round)
    .map(row => ({ ...row, cloud: collectStream(row, 'cloud'), boxes: collectStream(row, 'boxes') }));
  return {
    ...summarizeRows(collected),
    rounds: collected.map(row => ({ round: row.round, refreshHz: row.refreshHz, ...summarizeRows([row]) }))
  };
}

function median(values) {
  const sorted = values.toSorted((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

function measurePair(baseline, candidate) {
  if (baseline === null || candidate === null) return { baseline, candidate, delta: null };
  return { baseline, candidate, delta: candidate - baseline };
}

function relativeChange({ delta, baseline }) {
  if (delta === 0) return 0;
  return (delta / baseline) * 100;
}

function assessPairs(effects, positive, negative, majority) {
  const higher = effects.filter(value => value > 0).length;
  const lower = effects.filter(value => value < 0).length;
  if (positive && higher >= majority) return 'regression';
  if (negative && lower >= majority) return 'improved';
  if ((positive && higher > 0) || (negative && lower > 0) || (higher > 0 && lower > 0)) return 'inconclusive';
  return 'stable';
}

function assessLatency(pairs, medianDelta, medianPercent) {
  const effects = pairs.map(pair => {
    const material =
      Math.abs(pair.delta) > Math.max(latencyThresholdMs, (pair.baseline * latencyThresholdPercent) / 100);
    return material ? Math.sign(pair.delta) : 0;
  });
  const positive = medianDelta > latencyThresholdMs && medianPercent > latencyThresholdPercent;
  const negative = medianDelta < -latencyThresholdMs && medianPercent < -latencyThresholdPercent;
  return assessPairs(effects, positive, negative, Math.ceil((pairs.length * 2) / 3));
}

function compareLatency(metric, label, baseline, candidate, select, advisory) {
  const pairs = baseline.rounds.map((round, index) => ({
    round: round.round,
    ...measurePair(select(round).p95, select(candidate.rounds[index]).p95)
  }));
  if (pairs.some(pair => pair.delta === null)) return { metric, label, pairs, verdict: 'inconclusive' };

  const medianDelta = median(pairs.map(pair => pair.delta));
  const medianPercent = median(pairs.map(relativeChange));
  const verdict = advisory ? 'advisory' : assessLatency(pairs, medianDelta, medianPercent);
  return {
    metric,
    label,
    pairs: pairs.map(pair => ({
      ...pair,
      percent: Number.isFinite(relativeChange(pair)) ? relativeChange(pair) : null
    })),
    medianDelta,
    medianPercent: Number.isFinite(medianPercent) ? medianPercent : null,
    verdict
  };
}

function compareMisses(stream, baseline, candidate) {
  const metric = `${stream}Misses`;
  const label = stream === 'cloud' ? 'Cloud misses' : 'Box misses';
  const pairs = baseline.rounds.map((round, index) => ({
    round: round.round,
    ...measurePair(round[stream].missedPercent, candidate.rounds[index][stream].missedPercent)
  }));
  const delta = candidate[stream].missedPercent - baseline[stream].missedPercent;
  const effects = pairs.map(pair => Math.sign(pair.delta));
  const medianDelta = median(pairs.map(pair => pair.delta));
  const verdict = assessPairs(
    effects,
    delta >= missThreshold,
    delta <= -missThreshold,
    Math.ceil((pairs.length * 2) / 3)
  );
  return { metric, label, delta, medianDelta, pairs, verdict };
}

function checkTarget(metric, label, threshold, unit, baseline, candidate) {
  const meets = value => value !== null && (unit === '%' ? value >= threshold : value <= threshold);
  return {
    metric,
    label,
    threshold,
    unit,
    baseline: { value: baseline, met: meets(baseline) },
    candidate: { value: candidate, met: meets(candidate) }
  };
}

function checkCapacity(stream, baseline, candidate) {
  return baseline.rounds
    .map((round, index) => ({
      stream,
      round: round.round,
      baseline: round[stream].onTimePercent,
      candidate: candidate.rounds[index][stream].onTimePercent
    }))
    .filter(pair => pair.candidate < capacityFloor);
}

function compareSize(rows, points, provisional) {
  const selected = rows.filter(row => row.points === points);
  const baseline = summarizeSide(selected.filter(row => row.side === 'baseline'));
  const candidate = summarizeSide(selected.filter(row => row.side === 'candidate'));
  const streamNames = Object.keys(streamRates);
  const timingTargets = latencyTargets.filter(([, , , select]) => select(baseline));
  const targets = [
    ...streamNames.map(stream =>
      checkTarget(
        `${stream}OnTime`,
        `${stream === 'cloud' ? 'Cloud' : 'Box'} on-time`,
        onTimeTarget,
        '%',
        baseline[stream].onTimePercent,
        candidate[stream].onTimePercent
      )
    ),
    ...timingTargets.map(([metric, label, threshold, select]) =>
      checkTarget(metric, label, threshold, ' ms', select(baseline).p95, select(candidate).p95)
    )
  ];
  const comparisons = [
    ...streamNames.map(stream => compareMisses(stream, baseline, candidate)),
    ...timingTargets.map(([metric, label, , select]) =>
      compareLatency(metric, label, baseline, candidate, select, provisional && interactions.includes(metric))
    )
  ];
  const capacityFailures = streamNames.flatMap(stream => checkCapacity(stream, baseline, candidate));
  return { points, baseline, candidate, targets, comparisons, capacityFailures };
}

function assessMeasurements(metrics) {
  const failures = metrics.flatMap(size => size.capacityFailures);
  const statuses = new Set(metrics.flatMap(size => size.comparisons.map(item => item.verdict)));
  if (statuses.has('regression') || failures.some(pair => pair.baseline >= capacityFloor)) return 'regression';
  if (statuses.has('inconclusive') || failures.length > 0) return 'inconclusive';
  return statuses.has('improved') ? 'improved' : 'pass';
}

function labelCalibrationFindings(comparisons) {
  return comparisons.map(comparison => {
    const measuredVerdict = comparison.verdict;
    return ['stable', 'advisory'].includes(measuredVerdict)
      ? comparison
      : { ...comparison, measuredVerdict, verdict: 'noise' };
  });
}

function hasMatchingBuilds(baseline, candidate) {
  return typeof baseline?.hash === 'string' && baseline.hash.length > 0 && baseline.hash === candidate?.hash;
}

function scoreCalibrationComparison(rows, comparison, profile) {
  validateRows(rows, profile, { expectedSizes: [sizes[0]] });
  const baseline = summarizeSide(rows.filter(row => row.side === 'baseline'));
  const candidateRows = rows.filter(row => row.side === 'candidate');
  const candidate = summarizeSide(candidateRows);
  const slowed = summarizeSide(
    candidateRows.map(row => {
      const copy = { ...row };
      for (const metric of interactions) copy[metric] = row[metric].map(value => value + slowdownMs);
      return copy;
    })
  );
  const targets = latencyTargets.filter(([metric]) => interactions.includes(metric));
  return targets.map(([metric, label, , select]) => ({
    comparison,
    metric,
    observed: compareLatency(metric, label, baseline, candidate, select, false),
    slowdown: compareLatency(metric, label, baseline, slowed, select, false)
  }));
}

export function summarizeCalibration(controls) {
  return interactions.map(metric => {
    const comparisons = controls.filter(control => control.metric === metric);
    const stable = comparisons.filter(control => control.observed.verdict === 'stable').length;
    const detected = comparisons.filter(control => control.slowdown.verdict === 'regression').length;
    const pass = stable === calibrationCount && detected === calibrationCount;
    return { metric, stable, detected, verdict: pass ? 'pass' : 'inconclusive' };
  });
}

export function evaluateCalibration({ rows, baseline, candidate }) {
  validate(hasMatchingBuilds(baseline, candidate), 'Calibration requires identical build hashes');
  validate(Array.isArray(rows), 'Invalid calibration rows');
  const groups = Map.groupBy(rows, row => row?.comparison);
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

export function evaluate({ mode, rows, baseline, candidate, prepared = false, scenario = 'fixed' }) {
  validate(mode !== 'calibrate', `Invalid performance mode ${mode}`);
  validateRows(rows, profileFor(mode), { prepared, scenario });
  if (prepared) {
    validate(
      new Set(rows.filter(row => row.side === 'baseline').map(row => row.preparation.mode)).size === 1,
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

function number(value, digits = 2) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function formatTarget({ label, threshold, unit, baseline, candidate }) {
  const cell = ({ value, met }) => `${number(value, unit === '%' ? 3 : 2)}${unit} (${met ? 'met' : 'missed'})`;
  return `| ${label} | ${unit === '%' ? '≥' : '≤'} ${threshold}${unit} | ${cell(baseline)} | ${cell(candidate)} |`;
}

function formatTiming(label, summary) {
  return `| ${label} | ${summary.count} | ${['p50', 'p95', 'p99', 'max'].map(metric => number(summary[metric])).join(' | ')} |`;
}

function formatStreams(size) {
  return sides.flatMap(side =>
    Object.keys(streamRates).map(stream => {
      const { scheduled, late, skipped, longestStallMs } = size[side][stream];
      const rounds = size[side].rounds.map(round => number(round[stream].onTimePercent, 3)).join(', ');
      return `| ${side} ${stream} | ${scheduled} | ${late} | ${skipped} | ${rounds} | ${number(longestStallMs)} |`;
    })
  );
}

function formatComparison({ metric, label, pairs, verdict, measuredVerdict, medianDelta }, provisional) {
  const unit = metric.endsWith('Misses') ? 'pp' : 'ms';
  const deltas = pairs.map(pair => number(pair.delta, 3)).join(', ');
  const provisionalFindings = { regression: 'potential regression', improved: 'potential improvement' };
  const finding = measuredVerdict
    ? `calibration noise (measured ${measuredVerdict})`
    : (provisional && provisionalFindings[verdict]) || verdict;
  return `| ${label} | ${deltas} | ${number(medianDelta, 3)} ${unit} | ${finding} |`;
}

function formatRefresh({ rounds }) {
  return rounds.map(({ round, refreshHz }) => `round ${round} ${number(refreshHz)} Hz`).join(', ');
}

function formatPreparation(size) {
  if (!size.candidate.preparation) return [];
  return [
    'The player prepares one cloud 50 ms before release when supported. Preparation runs on the playback clock. Extra bytes describe one spare XYZ and RGBA snapshot, excluding object overhead.',
    '',
    '| Build | Mode | Attempts | Successes | Prepared publishes | Shorter publishes | Canceled | Fallback | Attempt p95 (ms) | Extra snapshot bytes |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...sides.map(side => {
      const { mode, attempts, succeeded, published, shorterPublished, canceled, fallback, duration } =
        size[side].preparation;
      const bytes = succeeded > 0 ? size.points * 16 : 0;
      return `| ${side} | ${mode} | ${attempts} | ${succeeded} | ${published} | ${shorterPublished} | ${canceled} | ${fallback} | ${number(duration.p95)} | ${bytes.toLocaleString('en-US')} |`;
    }),
    ''
  ];
}

function formatSize(size, provisional) {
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

function formatCalibration({ calibration, measuredVerdict, exitCode }) {
  if (!calibration) return [];
  const assessment = `Calibration used the same build on both sides. Measured outcome **${measuredVerdict}**.`;
  if (measuredVerdict === 'pass') return ['', assessment];
  const action = exitCode === 2 ? ' Repeat calibration under stable conditions.' : '';
  return ['', `${assessment} Observed changes reflect measurement noise.${action}`];
}

function formatCloudSizes(scenario) {
  if (!scenario || scenario === 'fixed') return [];
  const cycle = cloudSizes(sizes[1], scenario).map(count => count.toLocaleString('en-US'));
  return ['', `The ${scenario} workload cycles through ${cycle.join(', ')} active points.`];
}

export function formatReport(report) {
  const { mode, verdict, exitCode, baseline, candidate, environment, metrics = [], error } = report;
  const quick = mode === 'quick';
  const { samples } = profileFor(mode);
  return [
    '# Scene performance comparison',
    '',
    `**${verdict}** in ${mode} mode (exit ${exitCode}).`,
    ...formatCloudSizes(report.scenario),
    ...(error ? ['', String(error.message ?? error)] : []),
    ...formatCalibration(report),
    ...(quick
      ? ['', 'Quick interaction timings are advisory. Run verify to assess their timing across paired rounds.']
      : []),
    '',
    `Baseline \`${baseline?.hash ?? 'unknown'}\` · Candidate \`${candidate?.hash ?? 'unknown'}\``,
    `Browser workload \`${report.harnessHash ?? 'unknown'}\`.`,
    ...(metrics.some(size => size.points === sizes[0])
      ? [
          `At one million points each build runs ${samples.camera} camera moves, ${samples.pick} picks, ${samples.seek} seeks and ${samples.scrub} scrub bursts per round.`
        ]
      : []),
    '',
    `${environment?.browser?.version ?? 'Unknown browser'} · ${environment?.host?.cpu ?? 'Unknown CPU'} · ${environment?.refreshHz ?? 'Unknown'} Hz · Power ${environment?.powerState ?? 'unknown'}`,
    '',
    `The per-round capacity floor is ${capacityFloor}% on time. Misses include skipped generations and submissions over one period late. Timing targets use pooled samples. Paired comparisons use each round’s p95 and a material change over ${latencyThresholdMs} ms and ${latencyThresholdPercent}%, or a missed-rate change of at least ${missThreshold} percentage points across rounds.`,
    '',
    ...metrics.flatMap(size => formatSize(size, quick))
  ].join('\n');
}
