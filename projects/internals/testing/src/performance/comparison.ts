// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export const buildSides = ['baseline', 'candidate'] as const;
export type BuildSide = (typeof buildSides)[number];

interface RoundSample {
  round: number;
  side: string;
}

/** Joins both builds in first-seen round order. Pass rows for one workload at a time. */
export function pairRounds<Row extends RoundSample>(rows: readonly Row[]) {
  const rounds = new Map<number, Row[]>();
  for (const row of rows) {
    const samples = rounds.get(row.round);
    if (samples) samples.push(row);
    else rounds.set(row.round, [row]);
  }
  if (!rounds.size) throw new Error('No rounds to compare.');
  return Array.from(rounds, ([round, samples]) => {
    const baseline = requireSide(samples, round, 'baseline');
    const candidate = requireSide(samples, round, 'candidate');
    if (samples.length !== 2) throw new Error(`Unexpected build in round ${round}.`);
    return { round, baseline, candidate };
  });
}

function requireSide<Row extends RoundSample>(rows: readonly Row[], round: number, side: BuildSide) {
  const [match, duplicate] = rows.filter(row => row.side === side);
  if (!match || duplicate) throw new Error(`Expected exactly one build in round ${round} for ${side}.`);
  return match;
}

interface SamplePair<Value> {
  round: number;
  baseline: Value;
  candidate: Value;
}

interface EffectThresholds {
  absolute: number;
  percent: number;
}

/** Computes paired deltas and requires consistent changes across rounds. */
export function comparePairedLatency(
  pairs: readonly SamplePair<number | null>[],
  thresholds: EffectThresholds,
  advisory = false
) {
  validatePairs(pairs, [thresholds.absolute, thresholds.percent]);
  const deltas = pairs.map(pair => ({
    ...pair,
    delta: pair.baseline === null || pair.candidate === null ? null : pair.candidate - pair.baseline
  }));
  const complete = deltas.flatMap(({ round, baseline, candidate, delta }) =>
    baseline === null || delta === null ? [] : [{ round, baseline, candidate, delta }]
  );
  if (!complete.length || complete.length !== deltas.length) return { pairs: deltas, verdict: 'inconclusive' as const };
  const effects = complete.map(({ baseline, delta }) => {
    const threshold = Math.max(thresholds.absolute, (baseline * thresholds.percent) / 100);
    return Math.abs(delta) > threshold ? Math.sign(delta) : 0;
  });
  const measured = complete.map(pair => ({
    ...pair,
    percent: pair.delta === 0 ? 0 : (pair.delta / pair.baseline) * 100
  }));
  const medianDelta = upperMedian(measured.map(pair => pair.delta));
  const medianPercent = upperMedian(measured.map(pair => pair.percent));
  const verdict = advisory
    ? 'advisory'
    : assessEffects(effects, {
        positive: medianDelta > thresholds.absolute && medianPercent > thresholds.percent,
        negative: medianDelta < -thresholds.absolute && medianPercent < -thresholds.percent
      });
  return {
    pairs: measured.map(pair => ({ ...pair, percent: Number.isFinite(pair.percent) ? pair.percent : null })),
    medianDelta,
    medianPercent: Number.isFinite(medianPercent) ? medianPercent : null,
    verdict
  };
}

/** Assesses a pooled rate change and checks its direction across paired rounds. */
export function comparePairedRates(pairs: readonly SamplePair<number>[], pooledDelta: number, threshold: number) {
  validatePairs(pairs, [pooledDelta, threshold]);
  const deltas = pairs.map(pair => ({ ...pair, delta: pair.candidate - pair.baseline }));
  const medianDelta = upperMedian(deltas.map(pair => pair.delta));
  const verdict = assessEffects(
    deltas.map(pair => Math.sign(pair.delta)),
    {
      positive: pooledDelta >= threshold,
      negative: pooledDelta <= -threshold
    }
  );
  return { delta: pooledDelta, medianDelta, pairs: deltas, verdict };
}

function validatePairs(pairs: readonly SamplePair<number | null>[], parameters: readonly number[]) {
  if (!parameters.every(Number.isFinite)) throw new RangeError('Expected finite comparison parameters.');
  const rounds = new Set<number>();
  for (const { round, baseline, candidate } of pairs) {
    if (!Number.isSafeInteger(round) || rounds.has(round)) throw new RangeError('Expected distinct integer rounds.');
    rounds.add(round);
    if ([baseline, candidate].some(value => value !== null && !Number.isFinite(value))) {
      throw new RangeError('Expected finite paired samples.');
    }
  }
}

function upperMedian(values: readonly number[]) {
  const median = [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)];
  if (median === undefined) throw new Error('Expected paired samples.');
  return median;
}

function assessEffects(effects: readonly number[], { positive, negative }: { positive: boolean; negative: boolean }) {
  const majority = Math.ceil((effects.length * 2) / 3);
  const higher = effects.filter(value => value > 0).length;
  const lower = effects.filter(value => value < 0).length;
  if (positive && higher >= majority) return 'regression';
  if (negative && lower >= majority) return 'improved';
  if ((positive && higher > 0) || (negative && lower > 0) || higher * lower > 0) return 'inconclusive';
  return 'stable';
}
