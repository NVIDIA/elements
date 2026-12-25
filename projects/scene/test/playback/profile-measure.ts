// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { pairRounds } from '@internals/testing/performance';
import type { GPUPerformanceSession } from '@internals/vite/performance';
import type { WebGPUObserverSnapshot, WebGPUTestSession } from '@internals/vite/webgpu';

type Observation = Pick<WebGPUTestSession, 'errors' | 'resetObserver' | 'snapshotObserver'>;
export type ProfileSession<T> = Observation & Pick<GPUPerformanceSession<T>, 'call'>;

interface ProfilePlan<Response, Sample, Traffic> {
  warmup(): Promise<unknown>;
  sample(): Promise<Response>;
  reset?(): Promise<void>;
  checkOutput?(): Promise<void>;
  collect(result: Response): Sample;
  traffic(snapshot: WebGPUObserverSnapshot): Traffic;
}

interface EditingSample {
  edits?: readonly unknown[];
}

export async function measureProfiles<Profile, Response, Sample extends EditingSample, Traffic>(
  session: Observation,
  profiles: readonly Profile[],
  {
    observed,
    readRefreshRate,
    prepare
  }: {
    observed: boolean;
    readRefreshRate: () => Promise<number>;
    prepare: (profile: Profile, refreshHz: number) => Promise<ProfilePlan<Response, Sample, Traffic>>;
  }
) {
  const refreshHz = await readRefreshRate();
  const samples: (Sample & { traffic?: Traffic })[] = [];
  for (const profile of profiles) {
    const plan = await prepare(profile, refreshHz);
    await plan.warmup();
    await plan.reset?.();
    checkBrowserErrors(session);
    if (observed) await session.resetObserver();
    const result = await plan.sample();
    checkBrowserErrors(session);
    if (result === null || result === undefined)
      throw new Error(`Missing measurement for profile ${samples.length + 1}.`);
    const sample = plan.collect(result);
    if (!sample.edits?.length) throw new Error(`Missing edits for profile ${samples.length + 1}.`);
    // Output probes can submit GPU work. Keep them outside the observed window.
    const measured = observed ? { ...sample, traffic: plan.traffic(await session.snapshotObserver()) } : sample;
    await plan.checkOutput?.();
    checkBrowserErrors(session);
    samples.push(measured);
  }
  return { refreshHz, samples };
}

function checkBrowserErrors(session: Observation) {
  if (session.errors.length) throw new Error(session.errors.join('\n'));
}

export interface ProfileRow<Sample, Observed> {
  round: number;
  side: string;
  samples?: readonly (Sample | undefined)[];
  observed?: readonly (Observed | undefined)[];
}

export function pairProfiles<Profile, Sample extends EditingSample, Observed extends EditingSample, Summary>(
  rows: readonly ProfileRow<Sample, Observed>[],
  profiles: readonly Profile[],
  summarize: (sample: Sample, observed: Observed, slot: { profile: Profile; side: string; round: number }) => Summary
) {
  const pairs = pairRounds(rows);
  return profiles.map((profile, index) => {
    const summarizeSide = ({ samples, observed, side, round }: ProfileRow<Sample, Observed>) => {
      const sample = samples?.[index];
      const observation = observed?.[index];
      if (!sample?.edits?.length || !observation?.edits?.length) {
        throw new Error(`Missing sample in round ${round}, ${side}, profile ${index + 1}.`);
      }
      return summarize(sample, observation, { profile, side, round });
    };
    return {
      profile,
      pairs: pairs.map(({ round, baseline, candidate }) => ({
        round,
        baseline: summarizeSide(baseline),
        candidate: summarizeSide(candidate)
      }))
    };
  });
}
