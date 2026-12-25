// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import {
  WebGPUTestRunner,
  assertNativeWebGPUAdapter,
  delay,
  median,
  positiveEnvironmentInteger,
  type WebGPUTestEnvironment,
  type WebGPUProductionBoundary
} from '@internals/vite/webgpu';
import {
  openWorkload,
  expectMeasuredOperations,
  expectTruthfulMatrixUpdateRates,
  type WorkloadProfile,
  type WorkloadMetrics,
  type ProfileName
} from '../test/fixtures/webgpu/acceptance.js';
import { profiles, type ProfileDefinition } from '../test/fixtures/webgpu/profiles.js';

interface MeasurementRun {
  readonly budget: { readonly long: number; readonly p50: number; readonly p95: number };
  readonly checks: { readonly longFrames: boolean; readonly p50: boolean; readonly p95: boolean };
  readonly metrics: WorkloadMetrics;
  readonly run: number;
}

interface MeasurementProfileResult {
  readonly failure?: string;
  readonly profile: ProfileName;
  readonly runMedians: Record<string, number | null>;
  readonly runs: MeasurementRun[];
}

interface MeasuredWorkloadRun {
  readonly errors: readonly string[];
  readonly run: MeasurementRun;
  readonly workload: WorkloadProfile;
}

const mode = 'measure';
const runner = new WebGPUTestRunner({ mode, fixture: 'test/fixtures/webgpu/workload.ts' });
let boundary: WebGPUProductionBoundary;
let report: unknown;

beforeAll(async () => {
  boundary = await openWorkload(runner);
});

afterAll(async () => {
  try {
    if (report) {
      const reportPath = await runner.writeReport(mode, report);
      process.stdout.write(`Scene WebGPU ${mode} report: ${reportPath}\n`);
    }
  } finally {
    await runner.close();
  }
});

describe('Scene native WebGPU performance', () => {
  const results: MeasurementProfileResult[] = [];
  let environment: WebGPUTestEnvironment | undefined;
  const durationMs = positiveEnvironmentInteger('WEBGPU_TEST_DURATION_MS', 30_000);
  const runCount = positiveEnvironmentInteger('WEBGPU_TEST_RUNS', 3);
  const warmupMs = positiveEnvironmentInteger('WEBGPU_TEST_WARMUP_MS', 5_000);

  afterAll(() => {
    report = {
      boundary,
      environment,
      measurementAvailability: {
        frameCadence: true,
        gpuDuration: 'unavailable from the acceptance harness',
        longTasks: 'reported per run when PerformanceObserver supports longtask',
        memoryCategories: 'unavailable from the acceptance harness',
        presentationTiming: 'requestAnimationFrame interval and update-to-next-animation-frame proxies only'
      },
      provisionalReference: {
        label: 'Apple M5 Pro',
        matchesHost: environment?.host.cpu.includes('Apple M5 Pro') ?? false
      },
      results,
      runConfiguration: { durationMs, runCount, warmupMs }
    };
  });

  async function measureWorkloadRun(options: {
    readonly durationMs: number;
    readonly profile: ProfileDefinition;
    readonly run: number;
    readonly warmupMs: number;
  }): Promise<MeasuredWorkloadRun> {
    const session = await runner.load({
      deviceScaleFactor: options.profile.dpr,
      profile: options.profile.name
    });
    try {
      assertNativeWebGPUAdapter(session.adapter);
      environment ??= await runner.environmentReport(session);
      const workload = await session.call<WorkloadProfile>('getProfile');
      await delay(options.warmupMs);
      await session.call('startMeasurement');
      await delay(options.durationMs);
      const metrics = await session.call<WorkloadMetrics>('stopMeasurement');
      const budget = frameBudgetFor(options.profile.name);
      return {
        errors: [...session.errors],
        run: { budget, checks: frameBudgetChecks(metrics, budget), metrics, run: options.run },
        workload
      };
    } finally {
      await session.close();
    }
  }

  test.each(profiles)('$name meets its frame-time budget', async profile => {
    const runs: MeasurementRun[] = [];
    let failure: string | undefined;
    try {
      for (let run = 1; run <= runCount; run += 1) {
        const measured = await measureWorkloadRun({ durationMs, profile, run, warmupMs });
        runs.push(measured.run);

        expect(measured.run.checks).toEqual({ longFrames: true, p50: true, p95: true });
        expectMeasuredOperations(measured.run.metrics, profile);
        expectTruthfulMatrixUpdateRates(measured.run.metrics, profile, measured.workload);
        expect(measured.errors).toEqual([]);
      }
    } catch (error) {
      failure = describeFailure(error);
      throw error;
    } finally {
      results.push(summarizeMeasurementProfile(profile.name, runs, failure));
    }
  });
});

function frameBudgetFor(profile: ProfileName): MeasurementRun['budget'] {
  return profile === 'required' ? { long: 33.3, p50: 17.5, p95: 20 } : { long: 66.7, p50: 34, p95: 40 };
}

function frameBudgetChecks(metrics: WorkloadMetrics, budget: MeasurementRun['budget']): MeasurementRun['checks'] {
  const frameIntervals = metrics.frameIntervals;
  return {
    longFrames: frameIntervals.available && frameIntervals.missedPercent < 1,
    p50: frameIntervals.available && frameIntervals.p50 !== null && frameIntervals.p50 <= budget.p50,
    p95: frameIntervals.available && frameIntervals.p95 !== null && frameIntervals.p95 <= budget.p95
  };
}

function summarizeMeasurementProfile(
  profile: ProfileName,
  runs: readonly MeasurementRun[],
  failure: string | undefined
): MeasurementProfileResult {
  return {
    ...(failure ? { failure } : {}),
    profile,
    runMedians: {
      p50: median(runs.map(run => run.metrics.frameIntervals.p50)),
      p95: median(runs.map(run => run.metrics.frameIntervals.p95)),
      p99: median(runs.map(run => run.metrics.frameIntervals.p99))
    },
    runs: [...runs]
  };
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
