// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolve } from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import {
  WEBGPU_BUFFER_USAGE,
  WebGPUTestRunner,
  assertNativeWebGPUAdapter,
  collectWebGPUMemorySnapshot,
  delay,
  getCurrentWebGPUTextures,
  getWebGPUTestMode,
  getWebGPUWrites,
  median,
  positiveEnvironmentInteger,
  summarizeWebGPUResources,
  summarizeWebGPUWrites
} from '@internals/vite/webgpu';
import type {
  WebGPUObserverSnapshot,
  WebGPUProductionBoundary,
  WebGPUTestEnvironment,
  WebGPUTestSession
} from '@internals/vite/webgpu';
import { profiles, type ProfileDefinition } from '../performance/webgpu/profiles.js';

type ProfileName = ProfileDefinition['name'];

interface WorkloadProfile {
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

type ProfileProbeResult =
  | { readonly profile: 'shader-coverage'; readonly snapshot: WebGPUObserverSnapshot }
  | {
      readonly expectedPartialWriteBytes: number;
      readonly partitionEvidenceAvailable: false;
      readonly profile: 'partitioned-storage';
      readonly snapshot: WebGPUObserverSnapshot;
    }
  | {
      readonly expectedSourceWriteBytes: number;
      readonly expectedInstanceWriteBytes: number;
      readonly profile: 'mesh-updates';
      readonly snapshot: WebGPUObserverSnapshot;
    }
  | {
      readonly color: WebGPUObserverSnapshot;
      readonly index: number;
      readonly position: WebGPUObserverSnapshot;
      readonly profile: 'labels-10k';
      readonly snapshot: WebGPUObserverSnapshot;
      readonly text: WebGPUObserverSnapshot;
    }
  | {
      readonly after: { readonly framePosition: readonly number[]; readonly orbitTheta: number };
      readonly before: { readonly framePosition: readonly number[]; readonly orbitTheta: number };
      readonly cameraCount: number;
      readonly followFrame: string;
      readonly profile: 'camera-composition';
      readonly snapshot: WebGPUObserverSnapshot;
    }
  | {
      readonly bulkShapeCount: number;
      readonly declarativeChildPresent: boolean;
      readonly declarativeChildPresentDuringBulk: boolean;
      readonly declarativePosition: readonly number[];
      readonly profile: 'body-edits';
      readonly snapshot: WebGPUObserverSnapshot;
    }
  | {
      readonly layerCount: number;
      readonly profile: 'layer-tracking';
      readonly reconnected: boolean;
      readonly snapshot: WebGPUObserverSnapshot;
      readonly wasConnected: boolean;
    }
  | {
      readonly profile: 'lazy-recovery';
      readonly sceneConnected: boolean;
      readonly snapshot: WebGPUObserverSnapshot;
    };

interface LatencySummary {
  readonly available: boolean;
  readonly count: number;
  readonly missed: number;
  readonly missedPercent: number;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
}

interface WorkloadMetrics {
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

const mode = getWebGPUTestMode();
const matrixProfiles = profiles.filter(profile => profile.category === 'matrix');
const oitUsage = 0x14;
const indexBufferUsage = 0x10;
const geometryBufferUsage = WEBGPU_BUFFER_USAGE.storage | WEBGPU_BUFFER_USAGE.vertex | indexBufferUsage;
const baselineHarness = process.env.WEBGPU_TEST_BASELINE === '1';
const legacyBaselineHookTokens: readonly string[] = [
  'nve.scene.pick-driver.set',
  'nve.scene.label-testing',
  'nve.scene.label-capture.reset'
];
const productionBoundaryForbiddenTokens: string[] = [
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
const runner = new WebGPUTestRunner({
  harnessPath: 'performance/webgpu/index.html',
  projectRoot: resolve(import.meta.dirname, '..')
});
let boundary: WebGPUProductionBoundary;
let report: unknown;

beforeAll(async () => {
  boundary = await runner.inspectProductionBoundary({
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
});

test('keeps every production-boundary token outside baseline mode', () => {
  expect(boundaryForbiddenTokens(false)).toEqual(productionBoundaryForbiddenTokens);
  expect(boundaryForbiddenTokens(true)).toEqual(
    productionBoundaryForbiddenTokens.filter(token => !legacyBaselineHookTokens.includes(token))
  );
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

describe.runIf(mode === 'check')('Scene workload selection', () => {
  test('uses the required profile when the caller omits the name', async () => {
    const session = await runner.load();
    try {
      expect(await session.call('getProfile')).toMatchObject({ name: 'required', mode: 'baseline' });
    } finally {
      await session.close();
    }
  });

  test.each(profiles)('runs the declared operations for $name', async definition => {
    const session = await runner.load({ profile: definition.name, deviceScaleFactor: definition.dpr });
    try {
      const workload = await session.call<WorkloadProfile>('getProfile');
      expect(workload).toMatchObject({
        name: definition.name,
        mode: definition.category === 'matrix' ? definition.name : definition.mode,
        pointCount: definition.pointCount,
        markerCount: definition.markerCount,
        operations: definition.operations
      });
      expect(await session.page.evaluate(() => devicePixelRatio)).toBe(definition.dpr);
      await session.call('startMeasurement');
      // Wait for actual work, including the five-second reconnect cycle. Check mode has no timing budget.
      await vi.waitFor(
        async () => {
          expectMeasuredOperations(await session.call<WorkloadMetrics>('report'), definition);
        },
        { interval: 100, timeout: 20_000 }
      );
      const metrics = await session.call<WorkloadMetrics>('stopMeasurement');
      expectTruthfulMatrixUpdateRates(metrics, definition, workload);
      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });

  test.each(['stress-milion-points', '', 'constructor', '__proto__'])('rejects unknown profile "%s"', async profile => {
    await expect(runner.load({ profile }).then(session => session.close())).rejects.toThrow(
      `Unknown Scene workload profile: ${JSON.stringify(profile)}`
    );
  });
});

test.runIf(mode === 'check')('counts color submissions without counting picks or compute work', async () => {
  const session = await runner.load();
  try {
    await session.call('pause');
    expect(await session.call('colorSubmissionProbe')).toEqual({ color: 1, pick: 0, compute: 0, observed: false });
    expect(session.errors).toEqual([]);
  } finally {
    await session.close();
  }
});

describe.runIf(mode === 'check')('Scene WebGPU resource budgets', () => {
  let environment: WebGPUTestEnvironment;
  let session: WebGPUTestSession;
  let workload: WorkloadProfile;
  const checks: Record<string, unknown> = {};

  beforeAll(async () => {
    session = await runner.load({ observeWebGPU: true, profile: 'required' });
    await session.call('pause');
    workload = await session.call<WorkloadProfile>('getProfile');
    environment = await runner.environmentReport(session);
  });

  afterAll(async () => {
    if (!session) return;
    report = {
      boundary,
      checks,
      environment,
      measurementBoundary: 'external WebGPU call observer; timing budgets not measured',
      workload
    };
    await session.close();
  });

  test('skips picking work when no layer opts into interaction', async () => {
    await session.call('setInteraction', false);
    await session.resetObserver();
    await session.call('triggerAutomaticPointer');
    const snapshot = await session.snapshotObserver();
    checks.interactionDisabled = summarizeWebGPUResources(snapshot);

    expect(snapshot.renderPasses).toHaveLength(0);
    expect(snapshot.textureCopies).toHaveLength(0);
  });

  test('uses one scoped ID pass for opted-in interaction', async () => {
    await session.call('setInteraction', true);
    await session.resetObserver();
    await session.call('triggerAutomaticPointer');
    const snapshot = await session.snapshotObserver();
    await session.call('setInteraction', false);
    checks.interactionEnabled = summarizeWebGPUResources(snapshot);

    expect(snapshot.renderPasses.length).toBeGreaterThanOrEqual(1);
    expect(snapshot.textureCopies).toHaveLength(2);
    expect(snapshot.scissors).toContainEqual(expect.objectContaining({ height: 1, width: 1 }));
  });

  test('uploads one full point replacement', async () => {
    await session.resetObserver();
    await session.call('triggerPointUpdate');
    const writes = getWebGPUWrites(await session.snapshotObserver(), WEBGPU_BUFFER_USAGE.storage);
    checks.pointReplacementWrites = writes;

    expect(writes).toHaveLength(1);
    expect(writes[0]?.size).toBe(workload.pointCount * workload.pointStride);
  });

  test('uploads an opaque planar replacement once and reuses geometry buffers', async () => {
    await session.call('preparePlanarPoints');
    await session.resetObserver();
    await session.call('triggerPlanarPointUpdate');
    const snapshot = await session.snapshotObserver();
    const writes = getWebGPUWrites(snapshot, geometryBufferUsage);
    const expectedBytes = workload.pointCount * workload.pointStride;
    const created = geometryBufferCreates(snapshot);
    checks.planarReplacement = { created, expectedBytes, writes };

    expect(writes).toHaveLength(1);
    expect(writes[0]?.offset).toBe(0);
    expect(writes[0]?.size).toBeGreaterThanOrEqual(expectedBytes);
    expect(writes[0]?.size).toBeLessThanOrEqual(expectedBytes * 1.05);
    expect(created).toHaveLength(0);
  });

  test('keeps preparation off the GPU, uploads only active points, and reuses buffers when shrinking', async () => {
    const result = await session.call<{
      readonly hiddenTail: unknown;
      readonly hiddenUpdate: unknown;
      readonly originalTarget: unknown;
      readonly pendingTail: unknown;
      readonly pendingTarget: unknown;
      readonly prepared: WebGPUObserverSnapshot;
      readonly published: WebGPUObserverSnapshot;
      readonly retainedFeatureId: number;
      readonly retainedTarget: unknown;
      readonly shrink: WebGPUObserverSnapshot;
      readonly staleTarget: unknown;
      readonly updatedTarget: unknown;
    }>('preparedPlanarPublicationProbe');
    const { prepared, published, shrink, ...hits } = result;
    const writes = getWebGPUWrites(published, geometryBufferUsage);
    const shrinkWrites = getWebGPUWrites(shrink, geometryBufferUsage);
    checks.preparedPlanarPublication = { ...hits, shrinkWrites, writes };

    expect(prepared.submits).toHaveLength(0);
    expect(prepared.writes).toHaveLength(0);
    expect(geometryBufferCreates(prepared)).toHaveLength(0);
    expect(published.submits).toHaveLength(1);
    expect(writes).toMatchObject([
      { offset: 0, size: 24 },
      { offset: 36, size: 8 }
    ]);
    expect(geometryBufferCreates(published)).toHaveLength(0);
    expect(shrink.submits).toHaveLength(1);
    expect(shrinkWrites).toHaveLength(0);
    expect(geometryBufferCreates(shrink)).toHaveLength(0);
    expect(hits).toEqual({
      hiddenTail: null,
      hiddenUpdate: null,
      originalTarget: { index: 0, kind: 'point' },
      pendingTail: { index: 2, kind: 'point' },
      pendingTarget: null,
      retainedFeatureId: 300,
      retainedTarget: { index: 2, kind: 'point' },
      staleTarget: null,
      updatedTarget: { index: 1, kind: 'point' }
    });
  });

  test.each(
    [1_000, 10_000].flatMap(length => (['strip', 'loop', 'segments'] as const).map(topology => ({ length, topology })))
  )('publishes and picks $topology edits at $length vertices', async ({ length, topology }) => {
    type Publication = { readonly hits: unknown; readonly snapshot: WebGPUObserverSnapshot };
    const { append, edit, initial, regrow, replace, shrink, stride } = await session.call<
      Record<'append' | 'edit' | 'regrow' | 'replace' | 'shrink', Publication> & {
        readonly initial: unknown;
        readonly stride: number;
      }
    >('linePublicationProbe', topology, length);
    const independent = topology === 'segments';
    const loop = topology === 'loop';
    const appendCount = independent ? 2 : 1;
    const segment = (first: number, last = first + 1) => ({
      index: independent ? first / 2 : first,
      kind: 'segment',
      vertexIndices: [first, last]
    });
    const first = segment(0);
    const appended = segment(independent ? length : length - 1);
    const phases = [append, edit, shrink, regrow, replace].map(({ hits, snapshot }) => ({
      allocations: geometryBufferCreates(snapshot).length,
      hits,
      submits: snapshot.submits.length,
      writes: getWebGPUWrites(snapshot, geometryBufferUsage).map(({ offset, size }) => ({ offset, size }))
    }));
    checks[`linePublication-${topology}-${length}`] = { initial, phases };

    expect
      .soft(phases.map(phase => phase.writes))
      .toEqual([
        [{ offset: length * stride, size: appendCount * stride }],
        [{ offset: (length - 5) * stride, size: 2 * stride }],
        [],
        [{ offset: (length - 2) * stride, size: (2 + appendCount) * stride }],
        [{ offset: 0, size: length * stride }]
      ]);
    expect.soft(phases.map(phase => phase.allocations)).toEqual([0, 0, 0, 0, 0]);
    expect.soft(phases.map(phase => phase.submits)).toEqual([1, 1, 1, 1, 1]);
    expect.soft(initial).toEqual(loop ? segment(length - 1, 0) : null);
    expect(phases.map(phase => phase.hits)).toEqual([
      {
        appended,
        appendedClosure: loop ? segment(length, 0) : null,
        first,
        initialClosure: null,
        priorTailToAppend: independent ? null : appended
      },
      { incoming: segment(length - 6), outgoing: segment(length - 4), staleIncoming: null, staleOutgoing: null },
      {
        appended: null,
        appendedClosure: null,
        first,
        oldTail: null,
        shrunkClosure: loop ? segment(length - 3, 0) : null
      },
      {
        appended: null,
        appendedClosure: null,
        first,
        oldTail: null,
        restored: appended,
        restoredClosure: loop ? segment(length, 0) : null,
        restoredTail: segment(length - 2),
        shrunkClosure: null
      },
      { first, last: segment(length - 2), staleFirst: null, staleLast: null }
    ]);
  });

  test('uploads only the published 100-box range', async () => {
    const start = 100;
    await session.resetObserver();
    await session.call('triggerMarkerPublish', start);
    const snapshot = await session.snapshotObserver();
    const writes = getWebGPUWrites(snapshot, geometryBufferUsage);
    checks.markerRangeWrites = writes;

    expect(writes).toMatchObject([{ offset: start * workload.markerStride, size: 100 * workload.markerStride }]);
    expect(geometryBufferCreates(snapshot)).toHaveLength(0);
  });

  test.each([100, 1_000])('uploads only %i spaced changes among 10,000 boxes in one frame', async count => {
    await session.resetObserver();
    await session.call('triggerScatteredMarkerPublish', count);
    const snapshot = await session.snapshotObserver();
    const writes = getWebGPUWrites(snapshot, geometryBufferUsage);
    const stride = workload.markerStride;
    const stepBytes = (workload.markerCount / count) * stride;
    const upload = summarizeWebGPUWrites(writes);
    const allocations = geometryBufferCreates(snapshot).length;
    const submits = snapshot.submits.length;
    checks[`scatteredMarkerWrites-${count}`] = { allocations, changedBytes: count * stride, submits, upload };

    expect(upload.count).toBe(count);
    expect(writes.every((write, index) => write.offset === index * stepBytes && write.size === stride)).toBe(true);
    expect(allocations).toBe(0);
    expect(submits).toBe(1);
  });

  test('merges adjacent and overlapping marker ranges and preserves gap geometry and pick identity', async () => {
    const { hits, idle, published, regrow, shrink } = await session.call<{
      readonly hits: unknown;
      readonly idle: WebGPUObserverSnapshot;
      readonly published: WebGPUObserverSnapshot;
      readonly regrow: WebGPUObserverSnapshot;
      readonly shrink: WebGPUObserverSnapshot;
    }>('scatteredMarkerOutputProbe');
    const stride = workload.markerStride;
    const writes = getWebGPUWrites(published, geometryBufferUsage);
    const regrowWrites = getWebGPUWrites(regrow, geometryBufferUsage);
    checks.scatteredMarkerOutput = { hits, regrowWrites, writes };

    expect(writes).toMatchObject([
      { offset: 0, size: 3 * stride },
      { offset: 5 * stride, size: stride }
    ]);
    expect(getWebGPUWrites(shrink, geometryBufferUsage)).toHaveLength(0);
    expect(regrowWrites).toMatchObject([{ offset: 5 * stride, size: stride }]);
    expect(getWebGPUWrites(idle, geometryBufferUsage)).toHaveLength(0);
    for (const snapshot of [published, shrink, regrow, idle]) {
      expect(geometryBufferCreates(snapshot)).toHaveLength(0);
    }
    expect([published, shrink, regrow, idle].map(snapshot => snapshot.submits.length)).toEqual([1, 1, 1, 0]);
    expect(hits).toEqual({
      first: { featureId: 100, target: { index: 0, kind: 'instance' } },
      gap: { featureId: 103, target: { index: 3, kind: 'instance' } },
      hidden: null,
      last: { featureId: 105, target: { index: 5, kind: 'instance' } },
      restored: { featureId: 205, target: { index: 5, kind: 'instance' } },
      stale: null,
      unpublished: null
    });
  });

  test.each(['arrows', 'mesh'])('publishes scattered detection ranges for %s', async kind => {
    type Publication = {
      readonly instancesByPass: readonly (readonly number[])[];
      readonly snapshot: WebGPUObserverSnapshot;
    };
    const { hits, published, regrow, shrink } = await session.call<{
      readonly hits: unknown;
      readonly published: Publication;
      readonly regrow: Publication;
      readonly shrink: Publication;
    }>('detectionMarkerOutputProbe', kind);
    const stride = workload.markerStride;
    const stages = [published, shrink, regrow].map(({ instancesByPass, snapshot }) => ({
      allocations: geometryBufferCreates(snapshot).length,
      composites: snapshot.draws.filter(draw => draw.method === 'draw').length,
      instancesByPass,
      submits: snapshot.submits.length,
      writes: getWebGPUWrites(snapshot, geometryBufferUsage).map(({ offset, size }) => ({ offset, size }))
    }));
    checks[`detectionMarkerOutput-${kind}`] = { hits, stages };

    expect.soft(stages.map(stage => stage.writes)).toEqual([
      [
        { offset: 0, size: stride },
        { offset: 2 * stride, size: stride }
      ],
      [],
      [{ offset: stride, size: 2 * stride }]
    ]);
    expect.soft(stages.map(stage => stage.allocations)).toEqual([0, 0, 0]);
    expect.soft(stages.map(stage => stage.submits)).toEqual([1, 1, 1]);
    expect.soft(stages.map(stage => stage.composites)).toEqual([1, 1, 1]);
    // Each submission has an opaque pass, a translucent pass, and the fullscreen composite.
    expect.soft(stages.map(stage => stage.instancesByPass)).toEqual([
      [[3, 3], [3], []],
      [[3], [1], []],
      [[3, 3], [3], []]
    ]);
    const hit = (index: number, featureId: number, layer = 'edited') => ({
      featureId,
      layer,
      target: { index, kind: 'instance' }
    });
    expect(hits).toEqual({
      published: {
        first: hit(0, 200),
        gap: hit(1, 101),
        oldFirst: null,
        siblingFirst: hit(0, 200, 'sibling'),
        tail: hit(2, 102),
        unpublishedGap: null,
        unpublishedSibling: null
      },
      regrow: { gap: hit(1, 101), siblingTail: hit(2, 202, 'sibling'), staleTail: null, tail: hit(2, 202) },
      shrink: { first: hit(0, 200), tail: null }
    });
  });

  test('submits a camera move without uploading or reallocating geometry', async () => {
    await session.resetObserver();
    await session.call('triggerCameraMove');
    const snapshot = await session.snapshotObserver();
    const writes = getWebGPUWrites(snapshot, geometryBufferUsage);
    const created = geometryBufferCreates(snapshot);
    checks.cameraMove = { created, submits: snapshot.submits.length, writes };

    expect(snapshot.submits).toHaveLength(1);
    expect(writes).toHaveLength(0);
    expect(created).toHaveLength(0);
  });

  test('coalesces simultaneous publications and renders the latest point and box data', async () => {
    const { afterPicking, markerTarget, pointTarget, snapshot } = await session.call<{
      readonly afterPicking: WebGPUObserverSnapshot;
      readonly markerTarget: unknown;
      readonly pointTarget: unknown;
      readonly snapshot: WebGPUObserverSnapshot;
    }>('coalescedPublicationProbe');
    const writes = getWebGPUWrites(snapshot, geometryBufferUsage);
    const created = geometryBufferCreates(snapshot);
    checks.coalescedPublications = { created, markerTarget, pointTarget, submits: snapshot.submits.length, writes };

    expect(snapshot.submits).toHaveLength(1);
    expect(writes).toHaveLength(2);
    expect(writes).toContainEqual(expect.objectContaining({ offset: 0, size: 3 * workload.pointStride }));
    expect(writes).toContainEqual(
      expect.objectContaining({ offset: workload.markerStride, size: workload.markerStride })
    );
    expect(created).toHaveLength(0);
    expect(markerTarget).toEqual({ index: 1, kind: 'instance' });
    expect(pointTarget).toEqual({ index: 2, kind: 'point' });
    expect(getWebGPUWrites(afterPicking, geometryBufferUsage)).toEqual(writes);
  });

  test('submits no work after the paused scene settles', async () => {
    await session.call('pause');
    await session.resetObserver();
    await session.call('waitForIdleFrames');
    const snapshot = await session.snapshotObserver();
    checks.pausedIdle = summarizeWebGPUResources(snapshot);

    expect(snapshot.submits).toHaveLength(0);
  });

  test('shares one cacheable GPU payload across scene fan-out', async () => {
    const snapshot = await session.call<WebGPUObserverSnapshot>('fanoutProbe');
    const expectedBytes = 12_345 * workload.pointStride;
    const buffers = snapshot.buffers.filter(
      buffer =>
        buffer.epoch === snapshot.epoch &&
        (buffer.usage & WEBGPU_BUFFER_USAGE.storage) !== 0 &&
        buffer.size === expectedBytes
    );
    const writes = getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage).filter(write => write.size === expectedBytes);
    checks.fanout = { buffers: buffers.length, writes: writes.length };

    expect(buffers).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });

  test('keeps feature identity entirely outside WebGPU resources and frame work', async () => {
    const snapshots = await session.call<{
      readonly assigned: WebGPUObserverSnapshot;
      readonly baseline: WebGPUObserverSnapshot;
      readonly cleared: WebGPUObserverSnapshot;
    }>('featureIdentityProbe');
    const baseline = featureIdentityGPUActivity(snapshots.baseline);
    const assigned = featureIdentityGPUActivity(snapshots.assigned);
    const cleared = featureIdentityGPUActivity(snapshots.cleared);
    checks.featureIdentity = { assigned, baseline, cleared };

    expect(assigned).toEqual(baseline);
    expect(cleared).toEqual(baseline);
    expect(assigned).toEqual({
      createdBuffers: 0,
      createdPipelines: 0,
      createdShaders: 0,
      createdTextures: 0,
      destroys: 0,
      draws: 0,
      renderPasses: 0,
      storageWrites: 0,
      submits: 0,
      textureCopies: 0,
      writes: []
    });
  });

  test('creates explicit color and ID shader variants through browser WebGPU', async () => {
    const snapshot = await session.call<WebGPUObserverSnapshot>('shaderCoverageProbe');
    checks.shaderCoverage = summarizeWebGPUResources(snapshot);

    expect(snapshot.externalImageCopies).toHaveLength(1);
    expect(snapshot.draws.some(draw => draw.method === 'drawIndexedIndirect')).toBe(true);
    expect(snapshot.scissors).toContainEqual(expect.objectContaining({ height: 1, width: 1 }));
    expectShaderVariant(
      snapshot,
      'direct marker color',
      source =>
        source.includes('nve_load_marker(input.instanceIndex)') &&
        source.includes('marker.color.r') &&
        source.includes('fragmentOit') &&
        !isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'compacted marker color',
      source => source.includes('nve_compact_indices[input.instanceIndex]') && source.includes('fragmentOit')
    );
    expectShaderVariant(
      snapshot,
      'marker outline color',
      source => source.includes('marker.outlineColor.r') && source.includes('fragmentOit') && !isPickShader(source)
    );
    expectShaderVariant(snapshot, 'point color', source => source.includes('fn pointOffset') && !isPickShader(source));
    expectShaderVariant(
      snapshot,
      'triangle color',
      source =>
        source.includes('nve_load_stream_vertex(index)') && !source.includes('fn pointOffset') && !isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'connected line color',
      source => source.includes('struct LineOutput') && !isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'textured mesh color',
      source => source.includes('var textureSampler: sampler') && !isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'marker ID/depth',
      source => source.includes('marker.color.r') && isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'outline ID/depth',
      source => source.includes('marker.outlineColor.r') && isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'point ID/depth',
      source => source.includes('fn pointOffset') && isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'triangle ID/depth',
      source =>
        source.includes('nve_load_stream_vertex(index)') && !source.includes('fn pointOffset') && isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'connected line ID/depth',
      source => source.includes('struct LineOutput') && isPickShader(source)
    );
    expectShaderVariant(
      snapshot,
      'textured mesh ID/depth',
      source => source.includes('var textureSampler: sampler') && isPickShader(source)
    );
    expect(session.errors).toEqual([]);
  });

  test.each(matrixProfiles)('observes the actual $name workload operation', async ({ name: profileName }) => {
    const matrixSession = await runner.load({ observeWebGPU: true, profile: profileName });
    try {
      await matrixSession.call('pause');
      const matrixProfile = await matrixSession.call<WorkloadProfile>('getProfile');
      const probe = await matrixSession.call<ProfileProbeResult>('runProfileProbe');
      checks[`profile:${profileName}`] = { profile: matrixProfile, probe };
      expect(matrixProfile.name).toBe(profileName);
      expect(probe.profile).toBe(profileName);
      expect(matrixProfile.operations.length).toBeGreaterThan(0);
      expectMatrixProfileProbe(probe);
      expect(matrixSession.errors).toEqual([]);
    } finally {
      await matrixSession.call('teardown');
      await matrixSession.close();
    }
  });

  test('renders and picks the latest label text and both neighbors after rapid edits', async () => {
    const edits = [
      ['car 124', 'car 129'],
      ['car 129 mph', 'car 129 MPH'],
      ['car 9', 'car 7']
    ] as const;
    try {
      await session.call('openLabelOutputProbe');
      let previous = await waitForLabelOutput(session);
      for (const [superseded, latest] of edits) {
        await session.call('publishLabelOutputEdits', superseded, latest);
        const current = await waitForLabelOutput(session, previous.checksum);
        expect(await session.call('pickLabelOutputProbe', current.points)).toEqual([
          { featureId: 101, target: { index: 0, kind: 'label' } },
          { featureId: 102, target: { index: 1, kind: 'label' } },
          { featureId: 103, target: { index: 2, kind: 'label' } }
        ]);
        previous = current;
      }
    } finally {
      await session.call('closeLabelOutputProbe');
    }
  });

  test('keeps uniform traffic independent of record count', async () => {
    const small = summarizeWebGPUWrites(
      getWebGPUWrites(
        await session.call<WebGPUObserverSnapshot>('uniformTrafficProbe', 10),
        WEBGPU_BUFFER_USAGE.uniform,
        WEBGPU_BUFFER_USAGE.storage
      )
    );
    const large = summarizeWebGPUWrites(
      getWebGPUWrites(
        await session.call<WebGPUObserverSnapshot>('uniformTrafficProbe', 10_000),
        WEBGPU_BUFFER_USAGE.uniform,
        WEBGPU_BUFFER_USAGE.storage
      )
    );
    checks.uniformTraffic = { large, small };

    expect(large).toEqual(small);
  });

  test('allocates transparency targets only for translucent work', async () => {
    await session.call('setOpaque');
    await session.resetObserver();
    await session.call('resize', 1100, 620);
    const opaque = getCurrentWebGPUTextures(await session.snapshotObserver()).filter(
      texture => texture.usage === oitUsage
    );
    await session.resetObserver();
    await session.call('setTranslucent');
    const translucent = getCurrentWebGPUTextures(await session.snapshotObserver()).filter(
      texture => texture.usage === oitUsage
    );
    checks.opaqueOitTargets = opaque.length;
    checks.translucentOitTargets = translucent;

    expect(opaque).toHaveLength(0);
    expect(translucent).toHaveLength(2);
  });

  test('resizes and releases superseded render targets', async () => {
    await session.resetObserver();
    const canvas = await session.call<{ readonly height: number; readonly width: number }>('resize', 640, 360);
    const snapshot = await session.snapshotObserver();
    const targets = getCurrentWebGPUTextures(snapshot).filter(texture => texture.usage === oitUsage);
    checks.resizedOitTargets = targets;

    expect(targets).toHaveLength(2);
    expect(targets.every(texture => texture.width === canvas.width && texture.height === canvas.height)).toBe(true);
    expect(snapshot.destroys.filter(resource => resource.kind === 'texture').length).toBeGreaterThanOrEqual(3);
  });

  test('destroys observed resources and reports no page errors', async () => {
    await session.call('teardown');
    const snapshot = await session.snapshotObserver();
    checks.cleanup = summarizeWebGPUResources(snapshot);
    checks.sourceModes = {
      fanout: 'cacheable versioned source shared across two scenes',
      planarReplacement: 'opaque planar publication to a fixed-capacity PointBuffer',
      pointReplacement: 'raw mutable source with per-layer staging and GPU copy'
    };

    expect(snapshot.buffers.every(buffer => buffer.destroyed)).toBe(true);
    expect(snapshot.textures.every(texture => texture.destroyed)).toBe(true);
    expect(session.errors).toEqual([]);
  });
});

describe.runIf(mode === 'measure')('Scene native WebGPU performance', () => {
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

describe.runIf(mode === 'diagnostic')('Scene WebGPU diagnostics', () => {
  test('captures an observed native workload trace', async () => {
    const session = await runner.load({ observeWebGPU: true, profile: 'required' });
    try {
      assertNativeWebGPUAdapter(session.adapter);
      await session.call('pause');
      await session.resetObserver();
      const tracePath = await runner.captureTrace(session, {
        run: async () => {
          await session.call('resume');
          await delay(positiveEnvironmentInteger('WEBGPU_TEST_TRACE_MS', 3_000));
          await session.call('pause');
        }
      });
      const calls = await session.snapshotObserver();
      const environment = await runner.environmentReport(session);
      await session.call('teardown');
      report = {
        boundary,
        environment,
        externalCalls: summarizeWebGPUResources(calls),
        gpuDuration: 'unavailable unless the captured DevTools trace exposes a GPU duration event',
        tracePath
      };

      expect(session.errors).toEqual([]);
    } finally {
      await session.close();
    }
  });
});

describe.runIf(mode === 'lifecycle')('Scene WebGPU lifecycle', () => {
  test('releases resources across reconnect and device recovery loops', async () => {
    const loops = positiveEnvironmentInteger('WEBGPU_TEST_LIFECYCLE_LOOPS', 20);
    const session = await runner.load({
      allowedConsoleErrors: ['[device-lost]'],
      observeWebGPU: true,
      profile: 'required'
    });
    const cdp = await session.createCDPSession();
    try {
      assertNativeWebGPUAdapter(session.adapter);
      await session.call('pause');
      await cdp.send('Performance.enable');
      await cdp.send('HeapProfiler.collectGarbage');
      const before = await collectWebGPUMemorySnapshot(cdp, session.page);
      await session.call('reconnectLoop', loops);
      await session.call('recoverDevice');
      const recoveredResources = await session.snapshotObserver();
      const firstDeviceId = Math.min(...recoveredResources.devices.map(device => device.deviceId));

      expect(recoveredResources.devices.length).toBeGreaterThan(1);
      expect(
        recoveredResources.buffers.filter(buffer => buffer.deviceId === firstDeviceId).every(buffer => buffer.destroyed)
      ).toBe(true);
      expect(
        recoveredResources.textures
          .filter(texture => texture.deviceId === firstDeviceId)
          .every(texture => texture.destroyed)
      ).toBe(true);

      await cdp.send('HeapProfiler.collectGarbage');
      const after = await collectWebGPUMemorySnapshot(cdp, session.page);
      await session.call('teardown');
      const resources = await session.snapshotObserver();
      const beforeHeap = before.cdp.JSHeapUsedSize;
      const afterHeap = after.cdp.JSHeapUsedSize;
      const heapBound = beforeHeap === undefined ? undefined : beforeHeap * 1.25 + 5 * 1024 * 1024;
      report = {
        boundary,
        environment: await runner.environmentReport(session),
        loops,
        memory: { after, before, cdpHeapBoundBytes: heapBound ?? 'unavailable' },
        recoveredDeviceResources: summarizeWebGPUResources(recoveredResources),
        resources: summarizeWebGPUResources(resources)
      };

      expect(resources.buffers.every(buffer => buffer.destroyed)).toBe(true);
      expect(resources.textures.every(texture => texture.destroyed)).toBe(true);
      if (afterHeap !== undefined && heapBound !== undefined) expect(afterHeap).toBeLessThanOrEqual(heapBound);
      expect(session.errors).toEqual([]);
    } finally {
      await cdp.detach().catch(() => undefined);
      await session.close();
    }
  });
});

function isStandalonePerformanceExample(file: string): boolean {
  return /^dist\/scene\/performance\.examples\.(?:js|js\.map|json)$/u.test(file);
}

function boundaryForbiddenTokens(baseline: boolean): string[] {
  return baseline
    ? productionBoundaryForbiddenTokens.filter(token => !legacyBaselineHookTokens.includes(token))
    : productionBoundaryForbiddenTokens;
}

function fileName(file: string): string {
  return file.split('/').at(-1) ?? file;
}

function expectMeasuredOperations(metrics: WorkloadMetrics, profile: ProfileDefinition): void {
  expect(profile.operations.length).toBeGreaterThan(0);
  for (const operation of profile.operations) {
    expect(
      metrics.profileOperations[operation]?.count ?? 0,
      profile.name + ' did not execute ' + operation
    ).toBeGreaterThan(0);
  }
}

function expectTruthfulMatrixUpdateRates(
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

function expectMatrixProfileProbe(probe: ProfileProbeResult): void {
  expect(probe.snapshot.renderPasses.length).toBeGreaterThan(0);
  expect(probe.snapshot.draws.length).toBeGreaterThan(0);

  switch (probe.profile) {
    case 'shader-coverage':
      expect(probe.snapshot.shaderModules.length).toBeGreaterThan(0);
      expect(probe.snapshot.externalImageCopies.length).toBeGreaterThan(0);
      return;
    case 'partitioned-storage': {
      const writes = getWebGPUWrites(probe.snapshot, WEBGPU_BUFFER_USAGE.storage);
      expect(probe.partitionEvidenceAvailable).toBe(false);
      expect(writes.some(write => write.size === probe.expectedPartialWriteBytes)).toBe(true);
      return;
    }
    case 'mesh-updates': {
      const writes = getWebGPUWrites(probe.snapshot, WEBGPU_BUFFER_USAGE.storage);
      expect(writes.map(write => write.size).sort((left, right) => left - right)).toEqual(
        [probe.expectedInstanceWriteBytes, probe.expectedSourceWriteBytes].sort((left, right) => left - right)
      );
      expect(getWebGPUWrites(probe.snapshot, WEBGPU_BUFFER_USAGE.vertex)).toEqual([]);
      expect(probe.snapshot.externalImageCopies.length).toBeGreaterThan(0);
      return;
    }
    case 'labels-10k': {
      expectLabelEditTraffic(probe);
      return;
    }
    case 'camera-composition':
      expect(probe.cameraCount).toBe(2);
      expect(probe.followFrame).toBe('workload-target');
      expect(probe.after.orbitTheta).not.toBe(probe.before.orbitTheta);
      expect(probe.after.framePosition).not.toEqual(probe.before.framePosition);
      return;
    case 'body-edits':
      expect(probe.declarativePosition).toEqual([1, 0, 0]);
      expect(probe.declarativeChildPresent).toBe(true);
      expect(probe.declarativeChildPresentDuringBulk).toBe(false);
      expect(probe.bulkShapeCount).toBe(1);
      return;
    case 'layer-tracking':
      expect(probe.wasConnected).toBe(true);
      expect(probe.reconnected).toBe(true);
      expect(probe.layerCount).toBeGreaterThanOrEqual(12);
      return;
    case 'lazy-recovery':
      expect(probe.sceneConnected).toBe(true);
  }
}

function expectLabelEditTraffic(probe: Extract<ProfileProbeResult, { readonly profile: 'labels-10k' }>): void {
  const recordBytes = 24;
  const glyphBytes = 216; // Six drawable glyphs in "car 124".
  const full = getWebGPUWrites(probe.snapshot, WEBGPU_BUFFER_USAGE.storage);
  expect(full).toMatchObject([{ offset: 0, size: 10_000 * recordBytes }]);

  const record = { bufferId: full[0]?.bufferId, offset: probe.index * recordBytes, size: recordBytes };
  for (const edit of [probe.position, probe.color]) {
    expect(getWebGPUWrites(edit, WEBGPU_BUFFER_USAGE.storage)).toMatchObject([record]);
    expect(edit.submits).toHaveLength(1);
    expect(geometryBufferCreates(edit)).toHaveLength(0);
  }

  const textWrites = getWebGPUWrites(probe.text, WEBGPU_BUFFER_USAGE.storage);
  expect(textWrites).toHaveLength(2);
  expect(textWrites).toContainEqual(expect.objectContaining(record));
  expect(textWrites).toContainEqual(expect.objectContaining({ offset: probe.index * glyphBytes, size: glyphBytes }));
  expect(probe.text.submits).toHaveLength(1);
  expect(geometryBufferCreates(probe.text)).toHaveLength(0);
}

function waitForLabelOutput(session: WebGPUTestSession, previousChecksum?: number) {
  return vi.waitFor(
    async () => {
      const output = await readLabelOutput(session);
      expect(output.difference).toBe(0);
      expect(output.checksum).not.toBe(previousChecksum);
      return output;
    },
    { timeout: 5_000 }
  );
}

async function readLabelOutput(session: WebGPUTestSession) {
  const labelWidth = 320;
  const labelHeight = 192;
  const screenshot = await session.page.screenshot({
    clip: { x: 0, y: 0, width: labelWidth * 2, height: labelHeight }
  });
  return session.page.evaluate(
    async ({ png, width, height }) => {
      const bytes = Uint8Array.from(atob(png), character => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      try {
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        if (!context) throw new Error('Could not read the label screenshot.');
        context.drawImage(bitmap, 0, 0);
        const actual = context.getImageData(0, 0, width, height).data;
        const reference = context.getImageData(width, 0, width, height).data;
        const difference = actual.reduce((total, value, index) => total + Number(value !== reference[index]), 0);
        const checksum = actual.reduce((hash, value) => Math.imul(hash ^ value, 16_777_619), 2_166_136_261);
        // Select a solid pixel from each red, green, and blue label for the pick pass.
        const points = [0, 1, 2].map(channel => {
          const component = actual.findIndex((value, index) => index % 4 === channel && value >= 250);
          if (component < 0) throw new Error(`No visible label for color channel ${channel}.`);
          const pixel = Math.floor(component / 4);
          return [pixel % width, Math.floor(pixel / width)];
        });
        return { checksum, difference, points };
      } finally {
        bitmap.close();
      }
    },
    { png: screenshot.toString('base64'), width: labelWidth, height: labelHeight }
  );
}

function expectShaderVariant(
  snapshot: WebGPUObserverSnapshot,
  name: string,
  matches: (source: string) => boolean
): void {
  const module = snapshot.shaderModules.find(candidate => matches(candidate.code));
  expect(module, `Expected ${name} shader module`).toBeDefined();
  const entries = snapshot.renderPipelines
    .filter(pipeline => pipeline.shaderModuleId === module?.id)
    .flatMap(pipeline => [pipeline.vertexEntryPoint, pipeline.fragmentEntryPoint]);
  expect(entries, `Expected ${name} pipeline creation`).toContain('vertexMain');
  expect(entries, `Expected ${name} pipeline creation`).toContain('fragmentMain');
}

function isPickShader(source: string): boolean {
  return source.includes('fn nve_pick_output');
}

function featureIdentityGPUActivity(snapshot: WebGPUObserverSnapshot) {
  const inEpoch = <Entry extends { readonly epoch: number }>(entry: Entry) => entry.epoch === snapshot.epoch;
  return {
    createdBuffers: snapshot.buffers.filter(inEpoch).length,
    createdPipelines: snapshot.renderPipelines.filter(inEpoch).length,
    createdShaders: snapshot.shaderModules.filter(inEpoch).length,
    createdTextures: snapshot.textures.filter(inEpoch).length,
    destroys: snapshot.destroys.filter(inEpoch).length,
    draws: snapshot.draws.filter(inEpoch).length,
    renderPasses: snapshot.renderPasses.filter(inEpoch).length,
    storageWrites: getWebGPUWrites(snapshot, WEBGPU_BUFFER_USAGE.storage).length,
    submits: snapshot.submits.filter(inEpoch).length,
    textureCopies: snapshot.textureCopies.filter(inEpoch).length,
    writes: snapshot.writes.filter(inEpoch).map(write => ({ size: write.size, usage: write.usage }))
  };
}

function geometryBufferCreates(snapshot: WebGPUObserverSnapshot) {
  return snapshot.buffers.filter(
    buffer => buffer.epoch === snapshot.epoch && (buffer.usage & geometryBufferUsage) !== 0
  );
}
