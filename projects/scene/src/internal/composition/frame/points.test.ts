// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFixture, removeFixture, required } from '@internals/testing';
import { requiredAt } from '../../../../test/values.js';
import { setFrameConstraint } from './local-state.js';
import { invalidateFrameTransform, registerFrameState, setFrameTransform } from './local-state.js';
import { getLocalPoint, getWorldPoint } from './points.js';
import { updateFrameRegistry } from './registry.js';
import { resolveSceneFrameReferences } from './state.js';

describe('frame point conversion', () => {
  let fixture: HTMLElement | undefined;
  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
  });

  it('round trips through translated and rotated ancestors with independent immutable outputs', async () => {
    fixture = await createFixture(html`<div id="parent"><div id="point"></div></div>`);
    const parent = required(fixture.querySelector<HTMLElement>('#parent'), 'Expected #parent.');
    const frame = required(fixture.querySelector<HTMLElement>('#point'), 'Expected #point.');
    const scene = document.createElement('nve-scene');
    fixture.append(scene);
    scene.append(parent);
    registerFrameState(parent);
    registerFrameState(frame);
    setFrameTransform(parent, { position: [10, 20, 30], orientation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] });
    setFrameTransform(frame, { position: [2, 0, 0], orientation: [0, 0, 0, 1] });
    const input: [number, number, number] = [3, 0, 0];
    const world = required(getWorldPoint(frame, input), 'Expected get world point.');
    expect(world[0]).toBeCloseTo(10);
    expect(world[1]).toBeCloseTo(25);
    expect(world[2]).toBeCloseTo(30);
    const local = required(getLocalPoint(frame, world), 'Expected get local point.');
    local.forEach((value, index) => expect(value).toBeCloseTo(requiredAt(input, index)));
    expect(Object.isFrozen(world)).toBe(true);
    expect(Object.isFrozen(local)).toBe(true);
    expect(input).toEqual([3, 0, 0]);
    invalidateFrameTransform(parent);
    expect(getWorldPoint(frame, input)).toBeNull();
    expect(getLocalPoint(frame, world)).toBeNull();
  });

  it('shares ancestor evaluation across point reads until the pose or validity changes', async ({ onTestFinished }) => {
    fixture = await createFixture();
    const scene = document.createElement('nve-scene');
    const root = document.createElement('div');
    const tip = document.createElement('div');
    fixture.append(scene);
    scene.append(root);
    root.append(tip);
    registerFrameState(root);
    registerFrameState(tip);
    const parent = vi.spyOn(root, 'parentElement', 'get');
    onTestFinished(() => parent.mockRestore());
    expect(getWorldPoint(tip, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(getLocalPoint(root, [3, 2, 1])).toEqual([3, 2, 1]);
    expect(getLocalPoint(tip, [1, 2, 3])).toEqual([1, 2, 3]);
    expect(parent).toHaveBeenCalledTimes(1);

    setFrameTransform(root, { position: [1, 0, 0], orientation: [0, 0, 0, 1] });
    expect(getWorldPoint(tip, [1, 2, 3])).toEqual([2, 2, 3]);
    setFrameConstraint(root, 'pose', false);
    expect(getLocalPoint(tip, [2, 2, 3])).toBeNull();
    setFrameConstraint(root, 'pose', true);
    expect(getLocalPoint(tip, [2, 2, 3])).toEqual([1, 2, 3]);

    scene.remove();
    setFrameTransform(root, { position: [5, 0, 0], orientation: [0, 0, 0, 1] });
    fixture.append(scene);
    expect(getWorldPoint(tip, [1, 2, 3])).toEqual([6, 2, 3]);
  });

  it('discards reads from diagnostic listeners when new reference parents take effect', async ({ onTestFinished }) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => error.mockRestore());
    fixture = await createFixture();
    const scene = document.createElement('nve-scene');
    const model = document.createElement('nve-scene-model');
    const tool = document.createElement('div');
    const sensor = document.createElement('div');
    tool.setAttribute('name', 'tool');
    sensor.setAttribute('frame', 'absent/tool');
    fixture.append(scene);
    scene.append(model, sensor);
    model.append(tool);
    const frames = [model, tool, sensor];
    for (const frame of frames) registerFrameState(frame);
    updateFrameRegistry(scene, frames, []);
    const read = vi.fn(() => getWorldPoint(sensor, [0, 0, 0]));
    model.addEventListener('nve-scene-error', read, { once: true });
    resolveSceneFrameReferences(scene, frames, []);
    expect(read).toHaveReturnedWith([0, 0, 0]);
    expect(getWorldPoint(sensor, [0, 0, 0])).toBeNull();
  });

  it('returns null outside a connected scene and after removal', async () => {
    const detached = document.createElement('div');
    expect(getWorldPoint(detached, [0, 0, 0])).toBeNull();
    fixture = await createFixture(html`<div id="outside"></div><div id="inside"></div>`);
    const outside = required(fixture.querySelector<HTMLElement>('#outside'), 'Expected #outside.');
    const inside = required(fixture.querySelector<HTMLElement>('#inside'), 'Expected #inside.');
    const scene = document.createElement('nve-scene');
    fixture.append(scene);
    scene.append(inside);
    expect(getLocalPoint(outside, [0, 0, 0])).toBeNull();
    expect(getWorldPoint(inside, [1, 2, 3])).toEqual([1, 2, 3]);
    inside.remove();
    expect(getWorldPoint(inside, [1, 2, 3])).toBeNull();
  });

  it('rejects nonfinite or malformed points without throwing', async () => {
    fixture = await createFixture(html`<div id="point"></div>`);
    const frame = required(fixture.querySelector<HTMLElement>('#point'), 'Expected #point.');
    const scene = document.createElement('nve-scene');
    fixture.append(scene);
    scene.append(frame);
    expect(getWorldPoint(frame, [NaN, 0, 0])).toBeNull();
    expect(getLocalPoint(frame, [0, Infinity, 0])).toBeNull();
    // @ts-expect-error Validate malformed callers at the runtime boundary.
    expect(getWorldPoint(frame, [0, 0])).toBeNull();
  });
});
