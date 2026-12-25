// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { summarizeSamples } from '@internals/testing/performance';
import type { WebGPUMeasurementEnvironment } from '@internals/vite/webgpu';
import { measuredUpdates as sampleCount, warmupUpdates as warmupCount } from '../fixtures/playback/diagnostic.ts';

export const diagnosticSizes = Object.freeze([100_000, 500_000, 1_000_000, 2_000_000]);

const partitionToleranceMs = 0.005;
const measurements = [
  ['releaseMs', 'Scheduled release → publication start', 'ms'],
  ['publishMs', 'Point publication', 'ms'],
  ['beforeCopyMs', 'Publication start → first snapshot copy', 'ms'],
  ['copyMs', 'Typed-array copies within point publication', 'ms'],
  ['afterCopyMs', 'Remaining publication work between and after copies', 'ms'],
  ['boxesMs', 'Coincident box update and publication', 'ms'],
  ['waitMs', 'Wait for the submitting animation frame', 'ms'],
  ['prepareMs', 'Frame preparation excluding uploads', 'ms'],
  ['uploadMs', 'WebGPU writeBuffer calls', 'ms'],
  ['encodeMs', 'Command encoding excluding uploads', 'ms'],
  ['submitMs', 'WebGPU queue.submit call', 'ms'],
  ['afterSubmitMs', 'Submit return → color submission observation', 'ms'],
  ['totalMs', 'Publication start → color submission observation', 'ms'],
  ['copyCalls', 'Typed-array copies', 'calls'],
  ['copyBytes', 'Typed-array copy bytes', 'bytes'],
  ['storageWrites', 'WebGPU storage writes', 'calls'],
  ['storageBytes', 'WebGPU storage write bytes', 'bytes']
] as const;
type Metric = (typeof measurements)[number][0];
type DiagnosticSample = Record<Metric, number> & { generation: number };
interface DiagnosticRow {
  points: number;
  refreshHz: number;
  samples: DiagnosticSample[];
}
type DiagnosticSummary = ReturnType<typeof summarizeRow>[];
type Environment = Partial<Omit<WebGPUMeasurementEnvironment, 'browser' | 'host' | 'adapter'>> & {
  browser?: Partial<WebGPUMeasurementEnvironment['browser']>;
  host?: Partial<WebGPUMeasurementEnvironment['host']>;
  adapter?: Partial<WebGPUMeasurementEnvironment['adapter']>;
};
const totalStages = [
  'publishMs',
  'boxesMs',
  'waitMs',
  'prepareMs',
  'uploadMs',
  'encodeMs',
  'submitMs',
  'afterSubmitMs'
] as const;

function validate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new TypeError(message);
}

function validateSample(sample: DiagnosticSample | undefined, index: number, points: number) {
  const generation = warmupCount + index + 1;
  const label = `${points} points, generation ${generation}`;
  validate(sample?.generation === generation, `Invalid diagnostic generation for ${label}.`);
  for (const [field, , unit] of measurements) {
    const value = sample[field];
    const valid = (unit === 'ms' ? Number.isFinite(value) : Number.isSafeInteger(value)) && value >= 0;
    validate(valid, `Invalid diagnostic ${field} for ${label}.`);
  }

  const publish = sample.beforeCopyMs + sample.copyMs + sample.afterCopyMs;
  const total = totalStages.reduce((sum, field) => sum + sample[field], 0);
  validate(
    Math.abs(publish - sample.publishMs) <= partitionToleranceMs,
    `Inconsistent point publication for ${label}.`
  );
  validate(Math.abs(total - sample.totalMs) <= partitionToleranceMs, `Inconsistent total duration for ${label}.`);
}

function summarizeRow({ points, refreshHz, samples }: DiagnosticRow) {
  validate(Number.isFinite(refreshHz) && refreshHz > 0, `Invalid diagnostic refresh rate for ${points} points.`);
  validate(
    Array.isArray(samples) && samples.length === sampleCount,
    `Expected ${sampleCount} samples for ${points} points.`
  );
  for (const [index, sample] of samples.entries()) validateSample(sample, index, points);
  const summary: Partial<Record<Metric, { p50: number | null; p95: number | null }>> = {};
  for (const [field] of measurements) {
    const { p50, p95 } = summarizeSamples(samples.map(sample => sample[field]));
    summary[field] = { p50, p95 };
  }
  return { points, refreshHz, count: samples.length, measurements: summary };
}

export function summarizeDiagnostics(rows: readonly DiagnosticRow[]) {
  validate(
    Array.isArray(rows) && rows.length === diagnosticSizes.length,
    'Expected diagnostic data for all four sizes.'
  );
  const rowsBySize = new Map<number, DiagnosticRow>();
  const checkedRows: readonly DiagnosticRow[] = rows;
  for (const row of checkedRows) {
    const points = row.points;
    validate(
      diagnosticSizes.includes(points) && !rowsBySize.has(points),
      `Invalid or duplicate diagnostic size ${points}.`
    );
    rowsBySize.set(points, row);
  }
  return diagnosticSizes.map(points => {
    const row = rowsBySize.get(points);
    validate(row, `Missing diagnostic size ${points}.`);
    return summarizeRow(row);
  });
}

function formatMeasurements(summary: DiagnosticSummary) {
  const format = (value: number | null | undefined, unit: string) =>
    value === null || value === undefined ? '—' : unit === 'ms' ? value.toFixed(3) : value.toLocaleString('en-US');
  return measurements.map(([field, label, unit]) => {
    const cells = summary.map(row => {
      const { p50, p95 } = row.measurements[field] ?? {};
      return `${format(p50, unit)} / ${format(p95, unit)}`;
    });
    return `| ${label} (${unit}) | ${cells.join(' | ')} |`;
  });
}

function formatSummary(summary: DiagnosticSummary) {
  const headings = summary.map(({ points }) => points.toLocaleString('en-US')).join(' | ');
  const refresh = summary.map(({ refreshHz }) => refreshHz.toFixed(2)).join(' | ');
  return [
    '',
    `Clouds publish at 10 Hz and boxes at 30 Hz. At each size, ${sampleCount} measured cloud updates follow ${warmupCount} warmup updates. Each measured update includes a coincident 100-box publication.`,
    '',
    'These instrumented measurements are CPU-side wall-clock intervals. Release delay and animation-frame wait include scheduling. WebGPU timings measure time inside the CPU API calls. Timing ends at the color submission observation, before GPU completion or display presentation.',
    '',
    'The interval before the first snapshot copy includes validation and opacity classification. Copy time sums the typed-array copy calls. The remaining publication interval includes bookkeeping between and after those calls. The total starts when publication begins, after the scheduled release delay. Percentiles describe each stage independently.',
    '',
    `| Stage (p50 / p95) | ${headings} |`,
    `| --- | ${summary.map(() => '---:').join(' | ')} |`,
    `| Display refresh (Hz) | ${refresh} |`,
    ...formatMeasurements(summary)
  ];
}

function formatAdapter(adapter: Environment['adapter']) {
  const gpu = adapter?.description || [adapter?.vendor, adapter?.architecture].filter(Boolean).join(' ');
  return gpu ? `GPU ${gpu}` : '';
}

function formatEnvironment({ browser, host, adapter, viewport, devicePixelRatio, powerState }: Environment = {}) {
  return (
    [
      browser && [browser.name, browser.version].filter(Boolean).join(' '),
      host?.cpu,
      formatAdapter(adapter),
      viewport && `${viewport.width} × ${viewport.height} at DPR ${devicePixelRatio}`,
      powerState && `Power ${powerState}`
    ]
      .filter(Boolean)
      .join(' · ') || 'Environment unavailable.'
  );
}

export function formatDiagnostics({
  environment,
  candidate,
  summary,
  error
}: {
  environment?: Environment;
  candidate?: { hash?: string };
  summary?: DiagnosticSummary;
  error?: string;
}) {
  return [
    '# Scene point-cloud publication diagnostic',
    '',
    `Build \`${candidate?.hash ?? 'unknown'}\``,
    '',
    formatEnvironment(environment),
    ...(error ? ['', `Invalid diagnostic. ${error}`] : []),
    ...(summary ? formatSummary(summary) : []),
    ''
  ].join('\n');
}
