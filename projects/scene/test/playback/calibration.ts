// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { calibrationCount, profileFor, slowdownMs, summarizeCalibration } from './score.ts';

function formatInteraction({ metric, stable, detected, verdict }: ReturnType<typeof summarizeCalibration>[number]) {
  return `| ${metric} | ${stable}/${calibrationCount} | ${detected}/${calibrationCount} | ${verdict} |`;
}

interface ControlTiming {
  pairs: { delta: number | null }[];
  medianDelta?: number | null;
  verdict: string;
}
interface CalibrationControl {
  comparison: number;
  metric: string;
  observed: ControlTiming;
  slowdown: Omit<ControlTiming, 'pairs'>;
}

function formatControl({ comparison, metric, observed, slowdown }: CalibrationControl) {
  const timing = (value?: number | null) => value?.toFixed(3) ?? '—';
  const deltas = observed.pairs.map(pair => timing(pair.delta)).join(', ');
  return `| ${comparison} | ${metric} | ${deltas} | ${timing(observed.medianDelta)} | ${observed.verdict} | ${timing(slowdown.medianDelta)} | ${slowdown.verdict} |`;
}

export function formatCalibrationReport({
  verdict,
  exitCode,
  error,
  candidate,
  harnessHash,
  environment,
  controls,
  summary
}: {
  verdict?: string;
  exitCode?: number;
  error?: string;
  candidate?: { hash?: string };
  harnessHash?: string;
  environment?: unknown;
  controls?: CalibrationControl[];
  summary?: ReturnType<typeof summarizeCalibration>;
}) {
  const heading = `# Scene interaction calibration\n\n**${verdict}** (exit ${exitCode}).`;
  if (error) return `${heading}\n\n${error}\n`;
  const { samples, durationMs, warmupMs } = profileFor('calibrate');
  const comparisons = controls ?? [];
  const noisy = comparisons.filter(control => control.observed.verdict !== 'stable').length;
  const missed = comparisons.filter(control => control.slowdown.verdict !== 'regression').length;
  return [
    heading,
    '',
    `Both sides use \`${candidate?.hash}\`. Browser workload \`${harnessHash}\`.`,
    '',
    `Environment \`${JSON.stringify(environment)}\`.`,
    '',
    `Each side warms up for ${warmupMs / 1000} s and plays one million points and 10,000 boxes for ${durationMs / 1000} s. Each round measures ${samples.camera} camera moves and ${samples.pick} picks during playback, then ${samples.seek} seeks and ${samples.scrub} scrub bursts.`,
    `The controls add ${slowdownMs} ms to candidate latencies during scoring only. An interaction passes when all ${calibrationCount} identical-build comparisons are stable and all ${calibrationCount} synthetic slowdowns register as regressions.`,
    '',
    '| Interaction | Stable | Slowdowns detected | Calibration |',
    '| --- | ---: | ---: | --- |',
    ...(summary ?? summarizeCalibration(comparisons)).map(formatInteraction),
    '',
    'Paired p95 changes in ms',
    '',
    `| Comparison | Metric | Round deltas | Median | Observed | Median with +${slowdownMs} ms | Synthetic |`,
    '| ---: | --- | --- | ---: | --- | ---: | --- |',
    ...comparisons.map(formatControl),
    '',
    `Of ${comparisons.length} controls, ${noisy} showed noise and ${missed} missed the synthetic slowdown.`,
    exitCode === 0
      ? 'Run verify to check the full playback workload.'
      : 'Investigate timing variation before using the affected interactions to judge a change.',
    ''
  ].join('\n');
}
