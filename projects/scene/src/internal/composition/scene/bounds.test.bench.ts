// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { PointBuffer, ScenePoints } from '@nvidia-elements/scene/points';

import { required } from '@internals/testing';
import { requiredAt } from '../../../../test/values.js';
import { SceneCamera } from '../../../camera/camera.js';
import { CubeBuffer, SceneCubes } from '../../../cubes/cubes.js';
import { SceneFrame } from '../../../frame/frame.js';
import { SceneHeightfield } from '../../../heightfield/heightfield.js';
import { SceneMesh } from '../../../mesh/mesh.js';
import { Scene } from '../../../scene/scene.js';
import type { SceneBounds } from '../../math/bounds.js';
import type { SceneBoundsQueryOptions } from './bounds.js';
import '../../../camera/define.js';
import '../../../cubes/define.js';
import '../../../frame/define.js';
import '../../../points/define.js';
import '../../../scene/define.js';
import '../../../mesh/define.js';
import '../../../heightfield/define.js';

const options = { iterations: 10, throws: true, time: 750, warmupTime: 200 } satisfies BenchRunOptions;
const QUERY_BATCH = 64;
const BOX_COUNT = 10_000;
const BOX_EDIT = { start: 0, count: 100 };

// A detached scene exercises the synchronous public API before GPU initialization.
describe('scene playback bounds and camera fitting', () => {
  const unchanged = [
    { name: '1,000,000 planar points', createLayer: () => createPointLayer(1_000_000) },
    { name: '2,000,000 planar points', createLayer: () => createPointLayer(2_000_000) },
    { name: '10,000 boxes', createLayer: () => createBoxLayer().layer },
    { name: '2,000,000 planar points and 10,000 boxes', createLayer: () => createPlaybackFrame().frame }
  ];

  for (const { name, createLayer } of unchanged) {
    test(`queries bounds for unchanged ${name} ${QUERY_BATCH} times`, async ({ bench }) => {
      let scene: Scene;
      let selection: SceneBoundsQueryOptions;
      await bench('get bounds', () => {
        let checksum = 0;
        for (let query = 0; query < QUERY_BATCH; query++) checksum += requireBounds(scene, selection).maximum[0];
        return checksum;
      }).run({
        ...options,
        setup() {
          scene = new Scene();
          const layer = createLayer();
          scene.append(layer);
          selection = { content: [layer] };
          requireBounds(scene, selection);
        }
      });
    });
  }

  const playback = [
    {
      name: 'after publishing 100 changed boxes',
      prepare: ({ boxes }: ReturnType<typeof createPlaybackFrame>) => {
        const edited = Array.from({ length: BOX_EDIT.count }, (_, index) => boxes.source.at(index).position);
        let x = 150;
        return () => {
          x = -x;
          for (const position of edited) position.x = x;
          boxes.layer.publish(BOX_EDIT);
        };
      }
    },
    {
      name: 'after rotating their parent frame',
      prepare: ({ frame }: ReturnType<typeof createPlaybackFrame>) => {
        let yaw = 0.25;
        return () => {
          yaw = -yaw;
          frame.orientation = [0, 0, Math.sin(yaw * 0.5), Math.cos(yaw * 0.5)];
        };
      }
    }
  ];

  for (const { name, prepare } of playback) {
    test(`queries bounds for 2,000,000 planar points and 10,000 boxes ${name}`, async ({ bench }) => {
      let scene: Scene;
      let selection: SceneBoundsQueryOptions;
      let change: () => void;
      await bench('get bounds', { beforeEach: () => change() }, () => requireBounds(scene, selection)).run({
        ...options,
        setup() {
          scene = new Scene();
          const fixture = createPlaybackFrame();
          scene.append(fixture.frame);
          selection = { content: [fixture.frame] };
          requireBounds(scene, selection);
          change = prepare(fixture);
        }
      });
    });
  }

  test(`fits an orbit camera to precomputed playback bounds ${QUERY_BATCH} times`, async ({ bench }) => {
    let scene: Scene;
    let camera: SceneCamera;
    let firstBounds: SceneBounds;
    let secondBounds: SceneBounds;
    const fitOptions = { aspect: 16 / 9 };
    await bench('fit camera', () => {
      for (let index = 0; index < QUERY_BATCH; index += 1) {
        const bounds = index % 2 === 0 ? firstBounds : secondBounds;
        if (!scene.fitCamera(camera, bounds, fitOptions)) throw new Error('Expected the orbit camera to fit.');
      }
    }).run({
      ...options,
      setup() {
        scene = new Scene();
        const { frame } = createPlaybackFrame();
        scene.append(frame);
        const selection = { content: [frame] };
        firstBounds = requireBounds(scene, selection);
        frame.position = [10, 0, 0];
        secondBounds = requireBounds(scene, selection);
        camera = new SceneCamera();
        camera.behavior = 'orbit';
        scene.append(camera);
      }
    });
  });
});

function createPointLayer(count: number): ScenePoints {
  const layer = new ScenePoints();
  layer.source = new PointBuffer({ capacity: count }).setCount(count);
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (index % 1024) * 0.1;
    positions[index * 3 + 1] = Math.floor(index / 1024) * 0.05;
    positions[index * 3 + 2] = (index % 29) * 0.2;
  }
  layer.publishPlanar(positions, new Uint8Array(count * 4).fill(255));
  return layer;
}

function createBoxLayer() {
  const layer = new SceneCubes();
  const source = new CubeBuffer({ capacity: BOX_COUNT });
  for (let index = 0; index < BOX_COUNT; index += 1) {
    source.set(index, {
      position: [(index % 100) - 50, Math.floor(index / 100), index % 13],
      size: [0.5, 0.25, 1]
    });
  }
  layer.source = source;
  return { layer, source };
}

function createPlaybackFrame() {
  const frame = new SceneFrame();
  const boxes = createBoxLayer();
  frame.append(createPointLayer(2_000_000), boxes.layer);
  return { frame, boxes };
}

function requireBounds(scene: Scene, selection: SceneBoundsQueryOptions): SceneBounds {
  const bounds = scene.getBounds(selection);
  if (!bounds) throw new Error('Expected published scene bounds.');
  return bounds;
}

describe('published geometry bounds', () => {
  for (const side of [64, 256]) {
    const count = side * side;
    for (const kind of ['indexed mesh', 'heightfield'] as const) {
      test(`queries ${count} ${kind} samples ${QUERY_BATCH} times`, async ({ bench }) => {
        let scene: Scene;
        await bench('unchanged scene bounds', () => {
          let checksum = 0;
          for (let query = 0; query < QUERY_BATCH; query += 1) {
            const bounds = required(scene.getBounds({ content: [scene] }), 'Expected get bounds.');
            checksum += bounds.maximum[0] + bounds.maximum[2];
          }
          return checksum;
        }).run({
          ...options,
          async setup() {
            scene = new Scene();
            const heights = Float32Array.from({ length: count }, (_, index) => (index % 127) - 63);
            if (kind === 'heightfield') {
              const terrain = new SceneHeightfield();
              terrain.grid = { columns: side, rows: side, spacing: 0.25, heights };
              await terrain.loadComplete;
              scene.append(terrain);
            } else {
              const mesh = new SceneMesh();
              mesh.geometry = {
                positions: Float32Array.from({ length: count * 3 }, (_, index) =>
                  index % 3 === 0
                    ? Math.floor(index / 3) % side
                    : index % 3 === 1
                      ? Math.floor(index / 3 / side)
                      : requiredAt(heights, Math.floor(index / 3))
                ),
                indices: Uint32Array.from({ length: Math.floor(count / 3) * 3 }, (_, index) => index)
              };
              await mesh.loadComplete;
              scene.append(mesh);
            }
            if (!scene.getBounds({ content: [scene] })) throw new Error('Expected captured geometry bounds.');
          }
        });
      });
    }
  }
});
