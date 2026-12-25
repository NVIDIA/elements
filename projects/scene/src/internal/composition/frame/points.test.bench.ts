// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test, type BenchRunOptions } from 'vitest';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { configureSceneTesting, resetSceneTesting } from '../../../../test/platform.js';
import { requiredAt } from '../../../../test/values.js';
import type { SceneBody } from '../../../body/body.js';
import type { SceneModel } from '../../../model/model.js';
import type { Vec3 } from '../../math/types.js';
import '../../../joint/define.js';
import '../../../model/define.js';
import '../../../scene/define.js';

const options = { iterations: 10, throws: true, time: 750, warmupTime: 200 } satisfies BenchRunOptions;
const TIP_QUERIES = 100;

describe('scene articulated frame point queries', () => {
  for (const depth of [6, 32, 64]) {
    describe(`${depth} joints`, () => {
      for (const method of ['getWorldPoint', 'getLocalPoint'] as const) {
        for (const workload of ['one point per link', '100 points on the same tip']) {
          for (const pose of ['unchanged parent pose', 'after changing the parent pose']) {
            test(`${method}: ${workload}, ${pose}`, async ({ bench }) => {
              let fixture: HTMLElement | undefined;
              let model: SceneModel;
              let queries: { link: SceneBody; point: Vec3 }[];
              let moved = false;
              const beforeEach =
                pose === 'after changing the parent pose' ? () => setParentPose(model, (moved = !moved)) : undefined;

              await bench(`${method}, ${depth} joints, ${workload}, ${pose}`, { beforeEach }, () => {
                let checksum = 0;
                for (const { link, point } of queries)
                  checksum += required(link[method](point), 'Expected link[method].')[0];
                return checksum;
              }).run({
                ...options,
                async setup() {
                  configureSceneTesting({ requestAdapter: async () => null });
                  fixture = await createFixture();
                  const chain = await connectChain(fixture, depth);
                  model = chain.model;
                  const tip = requiredAt(chain.links, depth - 1);
                  const targets =
                    workload === 'one point per link' ? chain.links : Array<SceneBody>(TIP_QUERIES).fill(tip);
                  queries = targets.map((link, index) => ({ link, point: [1 + index / 4, 2, 3] }));

                  checkParentPose(chain.links, false);
                  setParentPose(model, true);
                  checkParentPose(chain.links, true);
                  setParentPose(model, false);
                  moved = false;
                },
                teardown() {
                  if (fixture) removeFixture(fixture);
                  resetSceneTesting();
                }
              });
            });
          }
        }
      }
    });
  }
});

async function connectChain(fixture: HTMLElement, depth: number) {
  const scene = document.createElement('nve-scene');
  scene.setAttribute('aria-label', 'Frame point benchmark');
  const model = document.createElement('nve-scene-model');
  const base = document.createElement('nve-scene-body');
  base.name = 'link-0';
  model.append(base);
  const links = Array.from({ length: depth }, (_, index) => {
    const link = document.createElement('nve-scene-body');
    link.name = `link-${index + 1}`;
    const joint = document.createElement('nve-scene-joint');
    joint.parent = `link-${index}`;
    joint.child = link.name;
    joint.type = 'prismatic';
    joint.axis = [1, 0, 0];
    joint.value = 1;
    model.append(link, joint);
    return link;
  });
  scene.append(model);
  fixture.append(scene);
  const members = model.querySelectorAll<HTMLElement>('nve-scene-body, nve-scene-joint');
  await Promise.all([scene, model, ...members].map(elementIsStable));
  return { model, links };
}

function setParentPose(model: SceneModel, moved: boolean): void {
  model.position = moved ? [4, 5, 6] : [0, 0, 0];
  model.orientation = moved ? [0, 0, 1, 0] : [0, 0, 0, 1];
}

function checkParentPose(links: SceneBody[], moved: boolean): void {
  const local: Vec3 = [1, 2, 3];
  links.forEach((link, index) => {
    const x = index + 2;
    const world: Vec3 = moved ? [4 - x, 3, 9] : [x, 2, 3];
    expect(link.getWorldPoint(local)).toEqual(world);
    expect(link.getLocalPoint(world)).toEqual(local);
  });
}
