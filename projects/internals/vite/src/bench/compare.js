// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';

function requireList(value, field) {
  if (!Array.isArray(value)) throw new Error(`Expected an array for ${field}.`);
  return value;
}

function requireName(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Expected a nonempty benchmark name.');
  return value;
}

function* cases(report) {
  if (report?.success !== true) throw new Error('Expected a successful Vitest JSON report.');
  for (const file of requireList(report.testResults, 'testResults')) {
    // The JSON reporter writes absolute paths and omits the browser project name.
    const path = requireName(file.name).replaceAll('\\', '/');
    const match = path.match(/(?:^|\/)(projects\/[^/]+\/src\/.+\.test\.bench\.ts)$/u);
    if (!match) throw new Error(`Cannot identify an Elements project and benchmark file in ${path}.`);
    if (file.status !== 'passed') throw new Error(`Unsuccessful file ${path}.`);
    for (const assertion of requireList(file.assertionResults, 'assertionResults')) {
      if (assertion.status === 'skipped' || assertion.status === 'todo') continue;
      if (assertion.status !== 'passed') throw new Error(`Unsuccessful test in ${path}.`);
      yield* assertionCases(match[1], assertion);
    }
  }
}

function* assertionCases(file, assertion) {
  const suite = requireList(assertion.ancestorTitles, 'ancestorTitles').map(requireName);
  const title = requireName(assertion.title);
  for (const group of requireList(assertion.benchmarks, 'benchmarks')) {
    const name = requireName(group.name);
    for (const task of requireList(group.tasks, 'tasks')) {
      const key = JSON.stringify([file, suite, title, name, requireName(task.name)]);
      const labels = [...suite, title];
      if (name !== labels.join(' > ')) labels.push(name);
      if (task.name !== labels.at(-1)) labels.push(task.name);
      yield { key, file, label: labels.join(' › '), task };
    }
  }
}

function indexReport(report, side) {
  try {
    const index = Map.groupBy(cases(report), item => item.key);
    if (!index.size) throw new Error('No benchmark tasks found.');
    return index;
  } catch (error) {
    throw new Error(`Invalid ${side} report. ${error.message}`, { cause: error });
  }
}

function optionalNonnegative(value) {
  return value == null || (Number.isFinite(value) && value >= 0);
}

function validMetric(metric) {
  return (
    Number.isFinite(metric?.mean) &&
    metric.mean > 0 &&
    optionalNonnegative(metric.rme) &&
    (metric.samplesCount == null || (Number.isSafeInteger(metric.samplesCount) && metric.samplesCount > 0))
  );
}

function compatible(task) {
  if (task.fromStore || !validMetric(task.latency) || !validMetric(task.throughput)) return false;
  const { samplesCount, p50, p99 } = task.latency;
  if (!optionalNonnegative(p50) || !optionalNonnegative(p99)) return false;
  return samplesCount == null || task.throughput.samplesCount == null || samplesCount === task.throughput.samplesCount;
}

function overlaps(a, b) {
  return Math.abs(a.mean - b.mean) <= (a.mean * a.rme + b.mean * b.rme) / 100;
}

function uncertainty(before, after) {
  const metrics = [before.latency, after.latency, before.throughput, after.throughput];
  if (before.latency.p50 === 0 || after.latency.p50 === 0) return 'zero median';
  if (metrics.some(metric => (metric.samplesCount ?? 0) < 2)) return 'insufficient sample data';
  if (metrics.some(metric => metric.rme == null)) return 'missing RME';
  return overlaps(before.latency, after.latency) || overlaps(before.throughput, after.throughput)
    ? 'margins overlap'
    : null;
}

function assess(before, after) {
  const reason = uncertainty(before, after);
  if (reason) return `Inconclusive (${reason})`;
  const lowerLatency = after.latency.mean < before.latency.mean;
  const higherThroughput = after.throughput.mean > before.throughput.mean;
  if (lowerLatency !== higherThroughput) return 'Inconclusive (metrics disagree)';
  return lowerLatency ? 'Faster in this pair' : 'Slower in this pair';
}

function compareCase(baseline = [], candidate = []) {
  const { file, label } = baseline[0] ?? candidate[0];
  const sides = { baseline, candidate };
  const duplicates = Object.keys(sides).filter(side => sides[side].length > 1);
  if (duplicates.length) return { file, label, status: `Duplicate (${duplicates.join(' and ')})` };
  const invalid = Object.keys(sides).filter(side => sides[side].some(item => !compatible(item.task)));
  if (invalid.length) return { file, label, status: `Incompatible ${invalid.join(' and ')}` };
  if (!baseline.length || !candidate.length) return { file, label, status: baseline.length ? 'Missing' : 'Added' };
  const before = baseline[0].task;
  const after = candidate[0].task;
  return { file, label, before, after, status: assess(before, after) };
}

export function compareReports(baseline, candidate) {
  const left = indexReport(baseline, 'baseline');
  const right = indexReport(candidate, 'candidate');
  const keys = new Set([...left.keys(), ...right.keys()]);
  return [...keys].sort().map(key => compareCase(left.get(key), right.get(key)));
}

function escapeCell(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll(/[\\|`*_[\]]/gu, '\\$&')
    .replaceAll(/\s+/gu, ' ');
}

const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 });

function estimate(metric) {
  const margin = metric.rme == null ? '—' : `${metric.rme.toFixed(2)}%`;
  return `${number.format(metric.mean)} ±${margin}`;
}

function change(before, after) {
  const delta = (after.mean / before.mean - 1) * 100;
  return `${estimate(before)} → ${estimate(after)} (${delta > 0 ? '+' : ''}${delta.toFixed(2)}%)`;
}

function sampleCount(task) {
  const count = task.latency.samplesCount ?? task.throughput.samplesCount;
  return count == null ? '—' : count.toLocaleString('en-US');
}

function tail(task) {
  return task.latency.p99 == null ? '—' : number.format(task.latency.p99);
}

function formatRow({ label, before, after, status }) {
  const metrics =
    before && after
      ? [
          change(before.latency, after.latency),
          `${tail(before)} → ${tail(after)}`,
          change(before.throughput, after.throughput),
          `${sampleCount(before)} → ${sampleCount(after)}`
        ]
      : ['—', '—', '—', '—'];
  return `| ${escapeCell(label)} | ${metrics.join(' | ')} | ${status} |`;
}

export function formatComparison(rows) {
  const compared = rows.filter(row => row.before).length;
  const inconclusive = rows.filter(row => row.status.startsWith('Inconclusive')).length;
  const lines = [
    '# Browser benchmark comparison',
    '',
    `${compared} of ${rows.length} cases compared, ${inconclusive} inconclusive. Baseline → candidate. Each mean includes its relative margin of error (RME) when available.`,
    '',
    'Advisory only. Repeat under the same conditions before drawing conclusions.'
  ];
  for (const [file, group] of Map.groupBy(rows, row => row.file)) {
    lines.push(
      '',
      `## ${escapeCell(file)}`,
      '',
      '| Case | Mean latency (ms) | p99 (ms) | Mean throughput (ops/s) | Samples | Result |',
      '| --- | ---: | ---: | ---: | ---: | --- |',
      ...group.map(formatRow)
    );
  }
  return lines.join('\n');
}

function readReport(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${path}. ${error.message}`, { cause: error });
  }
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--') args.shift();
    if (args.length !== 2) throw new Error('Usage: pnpm run bench:compare -- <baseline.json> <candidate.json>');
    console.log(formatComparison(compareReports(readReport(args[0]), readReport(args[1]))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
