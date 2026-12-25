// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import process from 'node:process';
import { expect } from 'vitest';

import type { WebGPUTestRunner } from '@internals/vite/webgpu';
import type { ProfileDefinition } from './profiles.js';

export type ProfileName = ProfileDefinition['name'];

export interface WorkloadProfile {
  readonly dpr: number;
  readonly expectedDynamicBytesPerSecond: number | null;
  readonly lineVertexCount: number;
  readonly mode: string;
  readonly markerPublishBytes: number;
  readonly markerPublishCount: number;
  readonly markerPublishesPerSecond: number;
  readonly markerCount: number;
  readonly markerStride: number;
  readonly name: ProfileName;
  readonly pointCount: number;
  readonly pointStride: number;
  readonly pointUpdateBytes: number;
  readonly pointUpdatesPerSecond: number;
  readonly translucent: boolean;
  readonly triangleVertexCount: number;
  readonly operations: readonly string[];
}

interface LatencySummary {
  readonly available: boolean;
  readonly count: number;
  readonly missed: number;
  readonly missedPercent: number;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
}

export interface WorkloadMetrics {
  readonly elapsedMs: number;
  readonly expectedDynamicBytesPerSecond: number | null;
  readonly frameIntervals: LatencySummary;
  readonly initialization: { readonly readyMs: number; readonly workloadPreparationMs: number };
  readonly longTasks: {
    readonly available: boolean;
    readonly count: number;
    readonly maxMs: number;
    readonly totalMs: number;
  };
  readonly markerPublishLatency: LatencySummary;
  readonly pickLatency: LatencySummary;
  readonly pointUpdateLatency: LatencySummary;
  readonly profileOperationEvidence: Record<string, string>;
  readonly profileOperations: Record<string, { readonly count: number; readonly latency: LatencySummary }>;
  readonly rejectedPickCount: number;
  readonly updateCounts: { readonly marker: number; readonly pick: number; readonly point: number };
}

const baselineHarness = process.env.WEBGPU_TEST_BASELINE === '1';
export const legacyBaselineHookTokens: readonly string[] = [
  'nve.scene.pick-driver.set',
  'nve.scene.label-testing',
  'nve.scene.label-capture.reset'
];
export const productionBoundaryForbiddenTokens: string[] = [
  '__webgpuTest',
  'nve.scene.tick-performance',
  'getPerformanceSnapshot',
  'getSceneInstanceUploadCount',
  'getSceneMeshUploadSnapshot',
  'getScenePickPerformanceSnapshot',
  'latestPointLatencyMs',
  ...legacyBaselineHookTokens,
  'reportValidationErrors',
  'Scene WebGPU validation error'
];
export async function openWorkload(runner: WebGPUTestRunner) {
  const boundary = await runner.inspectProductionBoundary({
    forbiddenSourcePatterns: [
      {
        message: 'imports the standalone performance example',
        pattern: /(?:performance\.examples|Elements\/Scene\/Performance)/u
      }
    ],
    forbiddenTokens: boundaryForbiddenTokens(baselineHarness),
    isAllowedFile: isStandalonePerformanceExample,
    isForbiddenFile: file =>
      file.startsWith('dist/performance/') || /(?:performance|\.test\.bench)\./u.test(fileName(file))
  });
  await runner.open();
  return boundary;
}

function isStandalonePerformanceExample(file: string): boolean {
  return /^dist\/scene\/performance\.examples\.(?:js|js\.map|json)$/u.test(file);
}

export function boundaryForbiddenTokens(baseline: boolean): string[] {
  return baseline
    ? productionBoundaryForbiddenTokens.filter(token => !legacyBaselineHookTokens.includes(token))
    : productionBoundaryForbiddenTokens;
}

function fileName(file: string): string {
  return file.split('/').at(-1) ?? file;
}

export function expectMeasuredOperations(metrics: WorkloadMetrics, profile: ProfileDefinition): void {
  expect(profile.operations.length).toBeGreaterThan(0);
  for (const operation of profile.operations) {
    expect(
      metrics.profileOperations[operation]?.count ?? 0,
      profile.name + ' did not execute ' + operation
    ).toBeGreaterThan(0);
  }
}

export function expectTruthfulMatrixUpdateRates(
  metrics: WorkloadMetrics,
  profile: ProfileDefinition,
  workload: WorkloadProfile
): void {
  if (profile.category !== 'matrix') return;
  expect(workload.expectedDynamicBytesPerSecond).toBeNull();
  expect(metrics.expectedDynamicBytesPerSecond).toBeNull();
  expect(workload.markerPublishBytes).toBe(0);
  expect(workload.markerPublishesPerSecond).toBe(0);
  expect(workload.pointUpdateBytes).toBe(0);
  expect(workload.pointUpdatesPerSecond).toBe(0);
}
