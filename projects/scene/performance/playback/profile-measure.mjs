// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export async function measureProfiles(session, profiles, observed, prepare) {
  const refreshHz = await session.call('readRefreshRate');
  const samples = [];
  for (const profile of profiles) {
    const plan = await prepare(profile, refreshHz);
    await session.call('sample', plan.warmup);
    if (plan.reset) await session.call('reset');
    checkBrowserErrors(session);
    if (observed) await session.resetObserver();
    const result = await session.call('sample', plan.sample);
    checkBrowserErrors(session);
    if (result == null) throw new Error(`Missing measurement for profile ${samples.length + 1}.`);
    const sample = plan.collect(result);
    if (!sample.edits?.length) throw new Error(`Missing edits for profile ${samples.length + 1}.`);
    // Output probes can submit GPU work. Keep them outside the observed window.
    if (observed) sample.traffic = plan.traffic(await session.snapshotObserver());
    if (plan.checkOutput) await session.call('checkOutput');
    checkBrowserErrors(session);
    samples.push(sample);
  }
  return { refreshHz, samples };
}

function checkBrowserErrors(session) {
  if (session.errors.length) throw new Error(session.errors.join('\n'));
}

export function pairProfiles(rows, profiles, summarize) {
  const rounds = Map.groupBy(rows, row => row.round);
  if (!rounds.size) throw new Error('No rounds to compare.');
  const pairs = Array.from(rounds, ([round, rows]) => {
    const baseline = oneSide(rows, round, 'baseline');
    const candidate = oneSide(rows, round, 'candidate');
    if (rows.length !== 2) throw new Error(`Unexpected build in round ${round}.`);
    return { round, baseline, candidate };
  });
  return profiles.map((profile, index) => {
    const summarizeSide = ({ samples, observed, side, round }) => {
      const sample = samples?.[index];
      const observation = observed?.[index];
      if (!sample?.edits?.length || !observation?.edits?.length) {
        throw new Error(`Missing sample in round ${round}, ${side}, profile ${index + 1}.`);
      }
      return summarize(sample, observation, profile, { side, round });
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

function oneSide(rows, round, side) {
  const matches = rows.filter(row => row.side === side);
  if (matches.length !== 1) throw new Error(`Expected exactly one build in round ${round} for ${side}.`);
  return matches[0];
}
