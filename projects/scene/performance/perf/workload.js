// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  boxCount,
  boxProbeFeature,
  changedBoxes,
  createBoxPublisher,
  createBoxSource,
  createClouds,
  createPointSource,
  pickFeature,
  pickProbe,
  targetProbes
} from './fixtures.js';
import { cloudSizes } from './cloud-sizes.js';
import { createCloudLookahead } from './lookahead.js';
import { motionOffsetMs, readRefreshRate, seekOffsetMs, submissionEvent, waitUntil } from './browser.js';

const width = 1280;
const height = 720;
const frustumHeight = 72;
const cloudRate = 10;
const profile = new URLSearchParams(location.search).get('profile') ?? '';
const [capacity, scenario = 'fixed'] = profile.split('-');
const pointCount = Number(capacity);
if (![100_000, 500_000, 1_000_000, 2_000_000].includes(pointCount)) {
  throw new Error(`Unexpected point count: ${pointCount}`);
}
const changesCount = scenario !== 'fixed';

const scene = document.createElement('nve-scene');
const camera = document.createElement('nve-scene-camera');
const points = document.createElement('nve-scene-points');
const boxes = document.createElement('nve-scene-cubes');
const clouds = createClouds(cloudSizes(pointCount, scenario), changesCount);
const boxSource = createBoxSource();
const publishBoxes = createBoxPublisher(boxes, boxSource);

scene.addEventListener('nve-scene-error', ({ detail }) => {
  console.error(`[${detail.code}] ${detail.message}`);
});
scene.setAttribute('aria-label', 'Scene playback performance');
camera.projection = 'orthographic';
camera.frustumHeight = frustumHeight;
points.size = 2;
points.source = createPointSource(pointCount);
boxes.source = boxSource;
scene.append(camera, points, boxes);
document.body.append(scene);

globalThis.__webgpuTestWorkload = {
  ready: scene.ready.then(initialize),
  diagnose,
  sample,
  visual
};

async function initialize() {
  const bounds = scene.getBoundingClientRect();
  if (
    innerWidth !== width ||
    innerHeight !== height ||
    devicePixelRatio !== 1 ||
    bounds.width !== width ||
    bounds.height !== height
  ) {
    throw new Error(`Scene playback requires ${width} × ${height} at DPR 1.`);
  }
  await submit(() => publishTarget(0, 0));
}

function publishCloud(generation) {
  const { count, positions, colors } = clouds[generation % clouds.length];
  if (changesCount) points.source.setCount(count);
  points.publishPlanar(positions, colors);
}

function prepareCloud(generation) {
  const { count, positions, colors } = clouds[generation % clouds.length];
  if (changesCount) points.source.setCount(count);
  return points.preparePlanar(positions, colors);
}

function publishTarget(target, generation) {
  publishCloud(target);
  publishBoxes(generation, clouds[target].target);
}

async function diagnose() {
  const { recordCoincidentUpdates } = await import('./diagnostic.js');
  await submit(() => publishTarget(0, 0));
  const refreshHz = await readRefreshRate();
  const samples = await recordCoincidentUpdates({
    clouds,
    changedBoxBytes: changedBoxes * boxes.constructor.layout.stride,
    submit,
    publishCloud,
    publishBoxes,
    refreshHz
  });
  const target = samples.at(-1).generation % clouds.length;
  await checkTargets(target, target);
  return { refreshHz, samples };
}

async function sample({ warmupMs, durationMs, samples, prepared = false }) {
  const refreshHz = await readRefreshRate();
  await runPlayback(
    warmupMs,
    { camera: Math.min(2, samples.camera), pick: Math.min(2, samples.pick) },
    refreshHz,
    prepared
  );
  const playback = await runPlayback(durationMs, samples, refreshHz, prepared);
  await checkPlaybackTail(playback);
  const { cloud, boxes, preparation } = playback;
  if (preparation?.mode === 'prepared') {
    const current = cloud.at(-1)[0] % clouds.length;
    const target = (current + 1) % clouds.length;
    const pending = prepareCloud(changesCount ? target : current);
    if (changesCount && pending) await checkCloudTarget(current);
    await seekTo(target, false, pending);
  }
  if (pointCount !== 1_000_000) return { durationMs, refreshHz, cloud, boxes, ...(prepared && { preparation }) };

  const seek = await measureSeeks(samples.seek, false, refreshHz);
  const scrub = await measureSeeks(samples.scrub, true, refreshHz);
  return { durationMs, refreshHz, ...playback, seek, scrub };
}

async function runPlayback(durationMs, samples, refreshHz, prepared) {
  // Start each playback at the same phase of the display's refresh cycle.
  const frameTime = await new Promise(requestAnimationFrame);
  const origin = frameTime + 250 / refreshHz;
  const lookahead =
    prepared && typeof points.preparePlanar === 'function'
      ? createCloudLookahead({
          origin,
          durationMs,
          periodMs: 1000 / cloudRate,
          prepareCloud,
          publishCloud,
          isShortCloud: generation => clouds[generation % clouds.length].count < pointCount
        })
      : undefined;
  const cloudStream = {
    rate: cloudRate,
    generation: 0,
    submitted: 0,
    samples: [],
    publish: lookahead?.publish ?? publishCloud
  };
  const boxStream = { rate: 30, generation: 0, submitted: 0, samples: [], publish: publishBoxes };
  const streams = [cloudStream, boxStream];
  const onSubmit = () => {
    const elapsed = performance.now() - origin;
    for (const stream of streams) {
      if (stream.generation === stream.submitted) continue;
      stream.submitted = stream.generation;
      stream.samples.push([stream.generation, elapsed]);
    }
  };

  const controller = new AbortController();
  const signal = controller.signal;
  scene.addEventListener(submissionEvent, onSubmit, { signal });
  try {
    const [, cameraTimes, pickTimes] = await Promise.all([
      playStreams(streams, origin, durationMs, signal, lookahead),
      measureMotion(origin, durationMs, samples.camera, changeCamera, 0.25, signal),
      measureMotion(origin, durationMs, samples.pick, pickKnownCube, 0.75, signal)
    ]);
    const preparation = lookahead?.statistics ?? {
      mode: 'synchronous',
      attempts: 0,
      succeeded: 0,
      durations: [],
      published: 0,
      shorterPublished: 0,
      canceled: 0,
      fallback: 0
    };
    return {
      cloud: cloudStream.samples,
      boxes: boxStream.samples,
      camera: cameraTimes,
      pick: pickTimes,
      ...(prepared && { preparation })
    };
  } finally {
    controller.abort();
    lookahead?.cancel();
  }
}

async function playStreams(streams, origin, durationMs, signal, lookahead) {
  const stopAt = origin + durationMs + 100;
  while (!signal.aborted) {
    const wakeAt = Math.min(stopAt, ...streams.map(stream => publishLatest(stream, origin, durationMs)));
    if (performance.now() >= stopAt) return;
    const next = Math.min(wakeAt, lookahead?.prepareNext(streams[0].generation) ?? Infinity);
    if (!lookahead || performance.now() < next) await waitUntil(next);
  }
}

function publishLatest(stream, origin, durationMs) {
  const total = Math.floor((durationMs * stream.rate) / 1000);
  const elapsed = performance.now() - origin;
  const latest = Math.min(total, Math.floor((elapsed * stream.rate) / 1000));
  if (latest > stream.generation) {
    stream.publish(latest);
    stream.generation = latest;
  }
  return stream.generation === total ? Infinity : origin + ((stream.generation + 1) * 1000) / stream.rate;
}

async function measureMotion(origin, durationMs, count, operation, phase, signal) {
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    await waitUntil(origin + ((index + phase) * durationMs) / count + motionOffsetMs(index));
    if (signal.aborted) break;
    samples.push(await operation(index));
  }
  return samples;
}

async function changeCamera(index) {
  const nextX = index % 2 === 0 ? 2 : -2;
  const started = performance.now();
  const submitted = await submit(() => {
    camera.position = [nextX, 0, 0];
  });
  const projected = project(pickProbe);
  const expectedX = width / 2 - (nextX * height) / frustumHeight;
  if (Math.abs(projected.clientX - expectedX) > 0.5) {
    throw new Error(`Submitted camera projection was ${projected.clientX}, expected ${expectedX}.`);
  }
  return submitted - started;
}

async function pickKnownCube() {
  const { clientX, clientY } = project(pickProbe);
  const started = performance.now();
  const hit = await scene.pick(clientX, clientY);
  const elapsed = performance.now() - started;
  checkBoxHit(hit, pickFeature, boxCount - 1);
  return elapsed;
}

async function measureSeeks(count, burst, refreshHz) {
  const samples = [];
  // Warm the resident restore and its verification before recording latency.
  await seekTo(0, burst);
  for (let index = 0; index < count; index += 1) {
    // Keep the previous pick readback from setting the phase of the next request.
    const frame = await new Promise(requestAnimationFrame);
    const offset = seekOffsetMs(index, refreshHz);
    if (offset) await waitUntil(frame + offset);
    samples.push(await seekTo((index + 1) % clouds.length, burst));
  }
  return samples;
}

async function seekTo(target, burst = false, pending) {
  let started;
  const submitted = await submit(() => {
    if (pending) {
      pending.cancel();
      if (pending.publish() !== false) throw new Error('Scene accepted a cloud canceled by a seek.');
    }
    if (burst) {
      publishTarget(1 - target, 1 - target);
      publishTarget(target, target);
      publishTarget(1 - target, 1 - target);
    }
    started = performance.now();
    publishTarget(target, target);
  });
  await checkTargets(target, clouds[target].target);
  return submitted - started;
}

async function checkPlaybackTail({ cloud, boxes }) {
  const cloudGeneration = cloud.at(-1)?.[0];
  const boxGeneration = boxes.at(-1)?.[0];
  if (!cloudGeneration || !boxGeneration) throw new Error('Scene playback did not submit both streams.');
  await checkTargets(cloudGeneration % clouds.length, boxGeneration % targetProbes.length);
}

async function checkTargets(cloudTarget, boxTarget) {
  const boxHit = await pickAt(targetProbes[boxTarget].box);
  checkBoxHit(boxHit, boxProbeFeature, 0);
  if (points.source.count !== clouds[cloudTarget].count) {
    throw new Error(`Expected ${clouds[cloudTarget].count} active points for resident target ${cloudTarget}.`);
  }
  await checkCloudTarget(cloudTarget);
  if (await pickAt(targetProbes[1 - boxTarget].box)) throw new Error('Scene still draws a superseded box.');
}

async function checkCloudTarget(cloudTarget) {
  const { count, probeStart, tail, target } = clouds[cloudTarget];
  const cloudHit = await pickAt(targetProbes[target].point);
  if (
    cloudHit?.layer !== points ||
    cloudHit.target.kind !== 'point' ||
    cloudHit.target.index < probeStart ||
    cloudHit.target.index >= count
  ) {
    throw new Error(`Resident target ${cloudTarget} is missing its submitted cloud probe.`);
  }
  if (await pickAt(targetProbes[1 - target].point)) throw new Error('Scene still draws a superseded point cloud.');
  if (tail) {
    const hit = await pickAt(tail);
    if (hit?.layer !== points || hit.target.kind !== 'point' || hit.target.index !== count - 1) {
      throw new Error(`Expected the last active point at index ${count - 1} for resident target ${cloudTarget}.`);
    }
    for (const stale of clouds) {
      if (stale.tail !== tail && (await pickAt(stale.tail)))
        throw new Error('Scene still draws an inactive cloud tail.');
    }
  }
}

async function visual(frame, prepared = false) {
  const { target } = clouds[frame];
  const pending = prepared && changesCount && typeof points.preparePlanar === 'function' && prepareCloud(frame);
  if (pending) {
    await submit(() => {
      if (pending.publish() !== true) throw new Error(`Scene rejected prepared visual target ${frame}.`);
      publishBoxes(frame, target);
    });
    await checkTargets(frame, target);
  } else {
    await seekTo(frame);
  }
  const { point, box, pointRGB } = targetProbes[target];
  const stale = targetProbes[1 - target];
  return {
    point: project(point),
    box: project(box),
    stalePoint: project(stale.point),
    staleBox: project(stale.box),
    pick: project(pickProbe),
    background: project([61, 32, 20]),
    pointRGB
  };
}

function checkBoxHit(hit, featureId, index) {
  if (
    hit?.layer !== boxes ||
    hit.featureId !== featureId ||
    hit.target.kind !== 'instance' ||
    hit.target.index !== index
  ) {
    throw new Error(`Expected submitted box feature ${featureId} at index ${index}.`);
  }
}

function project(position) {
  const projected = scene.getClientPoint(position);
  if (projected?.visibility !== 'visible') throw new Error(`Scene probe is outside the submitted view: ${position}.`);
  return projected;
}

function pickAt(position) {
  const { clientX, clientY } = project(position);
  return scene.pick(clientX, clientY);
}

async function submit(publish) {
  const controller = new AbortController();
  let timer;
  try {
    const submitted = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Scene did not submit the color frame within five seconds.')), 5000);
      scene.addEventListener(submissionEvent, () => resolve(performance.now()), {
        once: true,
        signal: controller.signal
      });
    });
    publish();
    return await submitted;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
