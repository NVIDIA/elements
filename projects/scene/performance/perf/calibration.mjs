// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { profileFor, slowdownMs } from './score.mjs';

function formatControl({ comparison, metric, observed, slowdown }) {
  const deltas = observed.pairs.map(pair => pair.delta.toFixed(3)).join(', ');
  return `| ${comparison} | ${metric} | ${deltas} | ${observed.medianDelta.toFixed(3)} | ${observed.verdict} | ${slowdown.medianDelta.toFixed(3)} | ${slowdown.verdict} |`;
}

export function formatCalibrationReport({ verdict, exitCode, error, candidate, harnessHash, environment, controls }) {
  const heading = `# Scene interaction calibration\n\n**${verdict}** (exit ${exitCode}).`;
  if (error) return `${heading}\n\n${error}\n`;
  const { samples, durationMs, warmupMs } = profileFor('calibrate');
  const noisy = controls.filter(control => control.observed.verdict !== 'stable').length;
  const missed = controls.filter(control => control.slowdown.verdict !== 'regression').length;
  return [
    heading,
    '',
    `Both sides use \`${candidate.hash}\`. Browser workload \`${harnessHash}\`.`,
    '',
    `Environment \`${JSON.stringify(environment)}\`.`,
    '',
    `Each side warms up for ${warmupMs / 1000} s and plays one million points and 10,000 boxes for ${durationMs / 1000} s. Each round measures ${samples.camera} camera moves and ${samples.pick} picks during playback, then ${samples.seek} seeks and ${samples.scrub} scrub bursts.`,
    `The controls add ${slowdownMs} ms to candidate latencies during scoring only. The table shows paired p95 changes in ms. Identical builds should score stable and each synthetic slowdown should score regression.`,
    '',
    `| Comparison | Metric | Round deltas | Median | Observed | Median with +${slowdownMs} ms | Synthetic |`,
    '| ---: | --- | --- | ---: | --- | ---: | --- |',
    ...controls.map(formatControl),
    '',
    `Of ${controls.length} controls, ${noisy} showed noise and ${missed} missed the synthetic slowdown.`,
    exitCode === 0
      ? 'Run verify to check the full playback workload.'
      : 'Investigate timing variation before using the affected interactions to judge a change.',
    ''
  ].join('\n');
}
