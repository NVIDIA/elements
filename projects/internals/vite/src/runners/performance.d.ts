// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { WebGPUTestSession, WebGPUMeasurementEnvironment } from '../index.js';
import type { PerformanceFiles } from './performance-snapshots.js';

type ProductionImports = Record<string, `/dist/${string}`>;

export declare function buildPerformanceFixtures(options: {
  entries: string[];
  production?: ProductionImports;
}): Promise<{ files: PerformanceFiles; hash: string }>;

interface Fixture<Operations> {
  path: string;
  readonly operations?: Operations;
}

/** Associate a browser entry with its module type without evaluating it in Node.js. */
export declare function performanceFixture<Operations>(
  path: `${string}.ts`
): Fixture<Operations extends { default: infer D } ? D : Operations>;

type OperationsOf<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? K : never }[keyof T];
export interface PerformanceSession<T> extends Pick<WebGPUTestSession, 'page' | 'errors'> {
  call<K extends OperationsOf<T>>(
    method: K,
    ...args: T[K] extends (...args: infer P) => unknown ? P : never
  ): Promise<T[K] extends (...args: never[]) => infer R ? Awaited<R> : never>;
}

export type GPUPerformanceSession<T> = PerformanceSession<T> & Omit<WebGPUTestSession, 'call'>;

export interface PerformanceReport<Result> {
  name: string;
  path: string;
  profile?: string;
  timing: string;
  units: string;
  warmup: number;
  rounds: number;
  worktree: { commit: string; status: string };
  workloadHash: string;
  productionHash: string;
  environment: Omit<WebGPUMeasurementEnvironment, 'adapter'> & Partial<Pick<WebGPUMeasurementEnvironment, 'adapter'>>;
  samples: Result[];
  observations: Result[];
  status: 'passed';
}

interface RunOptions<T, Result> {
  name: string;
  fixture: Fixture<T>;
  production?: ProductionImports;
  timing: string;
  units: string;
  rounds?: number;
  warmup?: number;
  timeout?: number;
  profile?: string;
  validate(sample: Result, observed: boolean): void | Promise<void>;
}

export declare function runPerformance<T, Result>(
  options: RunOptions<T, Result> &
    (
      | {
          webgpu?: never;
          measure(session: PerformanceSession<T>): Promise<Result>;
        }
      | {
          webgpu: 'native' | 'observe';
          measure(session: GPUPerformanceSession<T>, observed: boolean): Promise<Result>;
        }
    )
): Promise<PerformanceReport<Result>>;
