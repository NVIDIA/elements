// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export function createCloudLookahead({
  origin,
  durationMs,
  periodMs,
  prepareCloud,
  publishCloud,
  isShortCloud = () => false,
  now = () => performance.now()
}) {
  const statistics = {
    mode: 'prepared',
    attempts: 0,
    succeeded: 0,
    durations: [],
    published: 0,
    shorterPublished: 0,
    canceled: 0,
    fallback: 0
  };
  let pending;

  function prepareNext(publishedGeneration) {
    const generation = publishedGeneration + 1;
    const elapsedAtDeadline = generation * periodMs;
    if (elapsedAtDeadline > durationMs || pending?.generation === generation) return Infinity;

    const deadline = origin + elapsedAtDeadline;
    const release = deadline - periodMs / 2;
    const timestamp = now();
    // Give an already due publication priority if another stream delayed the clock.
    if (timestamp >= deadline) return deadline;
    if (timestamp < release) return release;
    cancel();
    const started = now();
    const token = prepareCloud(generation);
    statistics.durations.push(now() - started);
    statistics.attempts += 1;
    if (token) statistics.succeeded += 1;
    pending = { generation, token };
    return Infinity;
  }

  function publish(generation) {
    if (pending?.generation !== generation || !pending.token) {
      cancel();
      publishCloud(generation);
      statistics.fallback += 1;
      return;
    }
    if (pending.token.publish() !== true) throw new Error(`Scene rejected prepared cloud generation ${generation}.`);
    pending = undefined;
    statistics.published += 1;
    if (isShortCloud(generation)) statistics.shorterPublished += 1;
  }

  function cancel() {
    if (!pending) return;
    if (pending.token) {
      pending.token.cancel();
      statistics.canceled += 1;
    }
    pending = undefined;
  }

  return { prepareNext, publish, cancel, statistics };
}
