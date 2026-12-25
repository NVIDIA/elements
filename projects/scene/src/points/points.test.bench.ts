// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { required } from '@internals/testing';
import { cloudSizes } from '../../test/fixtures/playback/cloud-sizes.ts';
import { takeStreamingLayerRenderData } from '../internal/layers/streaming/layer-state.js';
import { PointBuffer, ScenePoints } from './index.js';
import './define.js';

const options = { iterations: 10, throws: true, time: 500, warmupTime: 200 } satisfies BenchRunOptions;

describe(ScenePoints.metadata.tag, () => {
  for (const capacity of [100_000, 1_000_000, 2_000_000]) {
    for (const mode of ['fixed', 'variable'] as const) {
      test(`${mode} planar scans at ${capacity} points`, async ({ bench }) => {
        const layer = document.createElement('nve-scene-points');
        const source = new PointBuffer({ capacity }).setCount(capacity);
        layer.source = source;
        const positions = Float32Array.from({ length: capacity * 3 }, (_, index) => (index % 1_000) / 10);
        const colors = new Uint8Array(capacity * 4).fill(255);
        const scans = cloudSizes(capacity, mode).map(count => ({
          count,
          xyz: positions.subarray(0, count * 3),
          rgba: colors.subarray(0, count * 4)
        }));
        layer.publishPlanar(positions, colors);
        takeStreamingLayerRenderData(layer);

        let index = 0;
        let scan = required(scans[0], 'Expected a nonempty scan sequence.');
        let prepared: ReturnType<ScenePoints['preparePlanar']>;
        function nextScan() {
          index = (index + 1) % scans.length;
          scan = required(scans[index], 'Expected a scan within the sequence.');
          if (mode === 'variable') source.setCount(scan.count);
          positions[0] = positions[0] === 1 ? -1 : 1;
        }
        function checkPublication() {
          const data = takeStreamingLayerRenderData(layer);
          if (!data.planar || data.count !== scan.count || !data.uploadRanges.length) {
            throw new Error('Expected a new planar snapshot for the active point count.');
          }
        }

        await bench('publishPlanar', { async: false, beforeEach: nextScan, afterEach: checkPublication }, () => {
          layer.publishPlanar(scan.xyz, scan.rgba);
        }).run(options);
        await bench(
          'preparePlanar',
          {
            async: false,
            beforeEach: nextScan,
            afterEach() {
              // Rotate the two snapshots as playback does, outside the preparation timer.
              if (!prepared?.publish()) throw new Error('Expected a fresh prepared scan without fallback.');
              checkPublication();
            }
          },
          () => {
            prepared = layer.preparePlanar(scan.xyz, scan.rgba);
          }
        ).run(options);
      });
    }
  }
});
