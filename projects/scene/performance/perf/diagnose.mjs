// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { measuredUpdates as sampleCount, warmupUpdates as warmupCount } from './diagnostic.js';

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
];
const totalStages = [
  'publishMs',
  'boxesMs',
  'waitMs',
  'prepareMs',
  'uploadMs',
  'encodeMs',
  'submitMs',
  'afterSubmitMs'
];

function validate(condition, message) {
  if (!condition) throw new TypeError(message);
}

function validateSample(sample, index, points) {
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

function summarizeRow({ points, refreshHz, samples }) {
  validate(Number.isFinite(refreshHz) && refreshHz > 0, `Invalid diagnostic refresh rate for ${points} points.`);
  validate(
    Array.isArray(samples) && samples.length === sampleCount,
    `Expected ${sampleCount} samples for ${points} points.`
  );
  for (const [index, sample] of samples.entries()) validateSample(sample, index, points);
  const summaries = measurements.map(([field]) => {
    const sorted = samples.map(sample => sample[field]).sort((left, right) => left - right);
    const percentile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1];
    return [field, { p50: percentile(0.5), p95: percentile(0.95) }];
  });
  return { points, refreshHz, count: samples.length, measurements: Object.fromEntries(summaries) };
}

export function summarizeDiagnostics(rows) {
  validate(
    Array.isArray(rows) && rows.length === diagnosticSizes.length,
    'Expected diagnostic data for all four sizes.'
  );
  const rowsBySize = new Map();
  for (const row of rows) {
    const points = row?.points;
    validate(
      diagnosticSizes.includes(points) && !rowsBySize.has(points),
      `Invalid or duplicate diagnostic size ${points}.`
    );
    rowsBySize.set(points, row);
  }
  return diagnosticSizes.map(points => summarizeRow(rowsBySize.get(points)));
}

function formatMeasurements(summary) {
  const format = (value, unit) => (unit === 'ms' ? value.toFixed(3) : value.toLocaleString('en-US'));
  return measurements.map(([field, label, unit]) => {
    const cells = summary.map(({ measurements }) => {
      const { p50, p95 } = measurements[field];
      return `${format(p50, unit)} / ${format(p95, unit)}`;
    });
    return `| ${label} (${unit}) | ${cells.join(' | ')} |`;
  });
}

function formatSummary(summary) {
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

function formatEnvironment({ browser, host, adapter, viewport, devicePixelRatio, powerState } = {}) {
  const gpu = adapter?.description || [adapter?.vendor, adapter?.architecture].filter(Boolean).join(' ');
  const display = viewport && `${viewport.width} × ${viewport.height} at DPR ${devicePixelRatio}`;
  return (
    [
      browser && [browser.name, browser.version].filter(Boolean).join(' '),
      host?.cpu,
      gpu && `GPU ${gpu}`,
      display,
      powerState && `Power ${powerState}`
    ]
      .filter(Boolean)
      .join(' · ') || 'Environment unavailable.'
  );
}

export function formatDiagnostics({ environment, candidate, summary, error }) {
  return [
    '# Scene point-cloud publication diagnostic',
    '',
    `Build \`${candidate?.hash ?? 'unknown'}\``,
    '',
    formatEnvironment(environment),
    ...(error ? ['', `Invalid diagnostic. ${String(error)}`] : []),
    ...(summary ? formatSummary(summary) : []),
    ''
  ].join('\n');
}
