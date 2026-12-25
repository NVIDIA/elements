// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { SceneCubes, type ScenePickHit } from '@nvidia-elements/scene/bundle.js';
import type { Vec3 } from '@nvidia-elements/scene';

import {
  pickOffsetMs,
  readRefreshRate,
  observeSubmissions,
  waitForCamera,
  waitForFramePhase,
  waitUntil
} from './browser.ts';
import { cloudSizes } from './cloud-sizes.ts';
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
  probeTarget,
  targetProbes
} from './fixtures.ts';
import { createCloudLookahead, type CloudPreparation } from './lookahead.ts';
import { createScene, height, width } from './scene-fixture.ts';

type ProbeTarget = ReturnType<typeof probeTarget>;
type PreparedCloud = ReturnType<typeof prepareCloud>;
type SubmissionSample = [generation: number, elapsedMs: number];

export interface InteractionCounts {
  camera: number;
  pick: number;
  seek: number;
  scrub: number;
}

export interface PlaybackOptions {
  warmupMs: number;
  durationMs: number;
  samples: InteractionCounts;
  prepared?: boolean;
}

interface PlaybackStreams {
  cloud: SubmissionSample[];
  boxes: SubmissionSample[];
  camera: number[];
  pick: number[];
  preparation?: CloudPreparation;
}

interface PlaybackStream {
  rate: number;
  generation: number;
  submitted: number;
  samples: SubmissionSample[];
  publish(generation: number): void;
}

export interface PlaybackTiming extends Pick<PlaybackStreams, 'cloud' | 'boxes' | 'preparation'> {
  durationMs: number;
  refreshHz: number;
  camera?: number[];
  pick?: number[];
  seek?: number[];
  scrub?: number[];
}
const frustumHeight = 72;
const cloudRate = 10;
const profile = new URLSearchParams(location.search).get('profile') ?? '';
const [capacity, scenario = 'fixed'] = profile.split('-');
const pointCount = Number(capacity);
if (![100_000, 500_000, 1_000_000, 2_000_000].includes(pointCount)) {
  throw new Error(`Unexpected point count: ${pointCount}`);
}
if (scenario !== 'fixed' && scenario !== 'variable' && scenario !== 'alternating') {
  throw new Error(`Unknown cloud size scenario ${scenario}.`);
}
const changesCount = scenario !== 'fixed';

const scene = createScene('Scene playback performance');
const camera = document.createElement('nve-scene-camera');
const points = document.createElement('nve-scene-points');
const boxLayer = document.createElement('nve-scene-cubes');
const clouds = createClouds(cloudSizes(pointCount, scenario), changesCount);
const boxSource = createBoxSource();
const pointSource = createPointSource(pointCount);
const publishBoxes = createBoxPublisher(boxLayer, boxSource);

camera.projection = 'orthographic';
camera.frustumHeight = frustumHeight;
points.size = 2;
points.source = pointSource;
boxLayer.source = boxSource;
scene.append(camera, points, boxLayer);
document.body.append(scene);

export const ready = scene.ready.then(initialize).catch((error: unknown) => {
  teardown();
  throw error;
});

export function teardown(): void {
  scene.remove();
}

async function initialize(): Promise<void> {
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

function getCloud(index: number) {
  const cloud = clouds[index];
  if (!cloud) throw new Error(`Unknown resident cloud ${index}.`);
  return cloud;
}

function publishCloud(generation: number): void {
  const { count, positions, colors } = getCloud(generation % clouds.length);
  if (changesCount) pointSource.setCount(count);
  points.publishPlanar(positions, colors);
}

function prepareCloud(generation: number) {
  const { count, positions, colors } = getCloud(generation % clouds.length);
  if (changesCount) pointSource.setCount(count);
  return points.preparePlanar(positions, colors);
}

function publishTarget(target: number, generation: number): void {
  publishCloud(target);
  publishBoxes(generation, getCloud(target).target);
}

export async function diagnose() {
  const { recordCoincidentUpdates } = await import('./diagnostic.ts');
  await submit(() => publishTarget(0, 0));
  const refreshHz = await readRefreshRate();
  const samples = await recordCoincidentUpdates({
    clouds,
    changedBoxBytes: changedBoxes * SceneCubes.layout.stride,
    submit,
    publishCloud,
    publishBoxes,
    refreshHz
  });
  const last = samples.at(-1);
  if (!last) throw new Error('Scene diagnostics observed no cloud updates.');
  const target = last.generation % clouds.length;
  await checkTargets(target, probeTarget(target));
  return { refreshHz, samples };
}

function validatePlayback({ warmupMs, durationMs, samples }: PlaybackOptions): void {
  if (!Number.isFinite(warmupMs) || warmupMs < 0 || !Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError('Expected valid playback and warmup durations.');
  }
  if (Object.values(samples).some(count => !Number.isInteger(count) || count < 0)) {
    throw new RangeError('Expected nonnegative integer interaction counts.');
  }
}

export async function sample(options: PlaybackOptions): Promise<PlaybackTiming> {
  validatePlayback(options);
  const { warmupMs, durationMs, samples, prepared = false } = options;
  const refreshHz = await readRefreshRate();
  const settings = { refreshHz, prepared };
  await runPlayback(warmupMs, { camera: Math.min(2, samples.camera), pick: Math.min(2, samples.pick) }, settings);
  const playback = await runPlayback(durationMs, samples, settings);
  const current = await checkPlaybackTail(playback);
  const { cloud, boxes, preparation } = playback;
  if (preparation?.mode === 'prepared') {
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

async function runPlayback(
  durationMs: number,
  samples: Pick<InteractionCounts, 'camera' | 'pick'>,
  { refreshHz, prepared }: { refreshHz: number; prepared: boolean }
): Promise<PlaybackStreams> {
  // Start each playback at the same phase of the display's refresh cycle.
  const frameTime = await new Promise<number>(requestAnimationFrame);
  const origin = frameTime + 250 / refreshHz;
  const lookahead =
    prepared && typeof points.preparePlanar === 'function'
      ? createCloudLookahead({
          origin,
          durationMs,
          periodMs: 1000 / cloudRate,
          prepareCloud,
          publishCloud,
          isShortCloud: generation => getCloud(generation % clouds.length).count < pointCount
        })
      : undefined;
  const cloudStream: PlaybackStream = {
    rate: cloudRate,
    generation: 0,
    submitted: 0,
    samples: [],
    publish: lookahead?.publish ?? publishCloud
  };
  const boxStream: PlaybackStream = { rate: 30, generation: 0, submitted: 0, samples: [], publish: publishBoxes };
  const streams = [cloudStream, boxStream] as const;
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
  observeSubmissions(scene, onSubmit, { signal });
  try {
    const waitForMove = (index: number) =>
      waitForCamera(index, origin + ((index + 0.25) * durationMs) / samples.camera, refreshHz);
    const waitForPick = (index: number) =>
      waitUntil(origin + ((index + 0.75) * durationMs) / samples.pick + pickOffsetMs(index));
    const [, cameraTimes, pickTimes] = await Promise.all([
      playStreams(streams, { origin, durationMs, signal }, lookahead),
      measureMotion({ count: samples.camera, signal }, waitForMove, changeCamera),
      measureMotion({ count: samples.pick, signal }, waitForPick, pickKnownCube)
    ]);
    const preparation: CloudPreparation = lookahead?.statistics ?? {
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

async function playStreams(
  streams: readonly [PlaybackStream, PlaybackStream],
  { origin, durationMs, signal }: { origin: number; durationMs: number; signal: AbortSignal },
  lookahead: ReturnType<typeof createCloudLookahead> | undefined
): Promise<void> {
  const stopAt = origin + durationMs + 100;
  while (!signal.aborted) {
    const wakeAt = Math.min(stopAt, ...streams.map(stream => publishLatest(stream, origin, durationMs)));
    if (performance.now() >= stopAt) return;
    const next = Math.min(wakeAt, lookahead?.prepareNext(streams[0].generation) ?? Infinity);
    if (!lookahead || performance.now() < next) await waitUntil(next);
  }
}

function publishLatest(stream: PlaybackStream, origin: number, durationMs: number): number {
  const total = Math.floor((durationMs * stream.rate) / 1000);
  const elapsed = performance.now() - origin;
  const latest = Math.min(total, Math.floor((elapsed * stream.rate) / 1000));
  if (latest > stream.generation) {
    stream.publish(latest);
    stream.generation = latest;
  }
  return stream.generation === total ? Infinity : origin + ((stream.generation + 1) * 1000) / stream.rate;
}

async function measureMotion(
  { count, signal }: { count: number; signal: AbortSignal },
  waitForRequest: (index: number) => Promise<void>,
  operation: (index: number) => Promise<number>
): Promise<number[]> {
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    await waitForRequest(index);
    if (signal.aborted) break;
    samples.push(await operation(index));
  }
  return samples;
}

async function changeCamera(index: number): Promise<number> {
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

async function pickKnownCube(): Promise<number> {
  const { clientX, clientY } = project(pickProbe);
  const started = performance.now();
  const hit = await scene.pick(clientX, clientY);
  const elapsed = performance.now() - started;
  checkBoxHit(hit, pickFeature, boxCount - 1);
  return elapsed;
}

async function measureSeeks(count: number, burst: boolean, refreshHz: number): Promise<number[]> {
  const samples = [];
  // Warm the resident restore and its verification before recording latency.
  await seekTo(0, burst);
  for (let index = 0; index < count; index += 1) {
    await waitForFramePhase(index, refreshHz);
    samples.push(await seekTo((index + 1) % clouds.length, burst));
  }
  return samples;
}

async function seekTo(target: number, burst = false, pending?: PreparedCloud): Promise<number> {
  let started = 0;
  const submitted = await submit(() => {
    if (pending) {
      pending.cancel();
      if (pending.publish()) throw new Error('Scene accepted a cloud canceled by a seek.');
    }
    if (burst) {
      publishTarget(1 - target, 1 - target);
      publishTarget(target, target);
      publishTarget(1 - target, 1 - target);
    }
    started = performance.now();
    publishTarget(target, target);
  });
  await checkTargets(target, getCloud(target).target);
  return submitted - started;
}

async function checkPlaybackTail({ cloud, boxes }: PlaybackStreams): Promise<number> {
  const cloudGeneration = cloud.at(-1)?.[0];
  const boxGeneration = boxes.at(-1)?.[0];
  if (!cloudGeneration || !boxGeneration) throw new Error('Scene playback did not submit both streams.');
  const cloudTarget = cloudGeneration % clouds.length;
  await checkTargets(cloudTarget, probeTarget(boxGeneration));
  return cloudTarget;
}

async function checkTargets(cloudTarget: number, boxTarget: ProbeTarget): Promise<void> {
  const boxHit = await pickAt(targetProbes[boxTarget].box);
  checkBoxHit(boxHit, boxProbeFeature, 0);
  if (pointSource.count !== getCloud(cloudTarget).count) {
    throw new Error(`Expected ${getCloud(cloudTarget).count} active points for resident target ${cloudTarget}.`);
  }
  await checkCloudTarget(cloudTarget);
  if (await pickAt(targetProbes[probeTarget(boxTarget + 1)].box))
    throw new Error('Scene still draws a superseded box.');
}

async function checkCloudTarget(cloudTarget: number): Promise<void> {
  const { count, probeStart, tail, target } = getCloud(cloudTarget);
  const cloudHit = await pickAt(targetProbes[target].point);
  if (
    cloudHit?.layer !== points ||
    cloudHit.target.kind !== 'point' ||
    cloudHit.target.index < probeStart ||
    cloudHit.target.index >= count
  ) {
    throw new Error(`Resident target ${cloudTarget} is missing its submitted cloud probe.`);
  }
  if (await pickAt(targetProbes[probeTarget(target + 1)].point))
    throw new Error('Scene still draws a superseded point cloud.');
  if (tail) await checkCloudTail(tail, count - 1, cloudTarget);
}

async function checkCloudTail(tail: Vec3, index: number, cloudTarget: number): Promise<void> {
  const hit = await pickAt(tail);
  if (hit?.layer !== points || hit.target.kind !== 'point' || hit.target.index !== index) {
    throw new Error(`Expected the last active point at index ${index} for resident target ${cloudTarget}.`);
  }
  for (const stale of clouds) {
    if (stale.tail && stale.tail !== tail && (await pickAt(stale.tail))) {
      throw new Error('Scene still draws an inactive cloud tail.');
    }
  }
}

export async function visual(frame: number, prepared = false) {
  const { target } = getCloud(frame);
  const pending = prepared && changesCount && typeof points.preparePlanar === 'function' && prepareCloud(frame);
  if (pending) {
    await submit(() => {
      if (!pending.publish()) throw new Error(`Scene rejected prepared visual target ${frame}.`);
      publishBoxes(frame, target);
    });
    await checkTargets(frame, target);
  } else {
    await seekTo(frame);
  }
  const { point, box, pointRGB } = targetProbes[target];
  const stale = targetProbes[probeTarget(target + 1)];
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

function checkBoxHit(hit: ScenePickHit | null, featureId: number, index: number): void {
  if (
    hit?.layer !== boxLayer ||
    hit.featureId !== featureId ||
    hit.target.kind !== 'instance' ||
    hit.target.index !== index
  ) {
    throw new Error(`Expected submitted box feature ${featureId} at index ${index}.`);
  }
}

function project(position: Readonly<Vec3>) {
  const projected = scene.getClientPoint(position);
  if (projected?.visibility !== 'visible') throw new Error(`Scene probe is outside the submitted view: ${position}.`);
  return projected;
}

function pickAt(position: Readonly<Vec3>) {
  const { clientX, clientY } = project(position);
  return scene.pick(clientX, clientY);
}

async function submit(publish: () => void): Promise<number> {
  const controller = new AbortController();
  let timer: number | undefined;
  try {
    const submitted = new Promise<number>((resolve, reject) => {
      timer = window.setTimeout(
        () => reject(new Error('Scene did not submit the color frame within five seconds.')),
        5000
      );
      observeSubmissions(scene, () => resolve(performance.now()), {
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
