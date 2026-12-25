// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { configureSceneTesting, resetSceneTesting } from '../../test/platform.js';
import { getNamedSceneFrame } from '../internal/composition/frame/state.js';
import { type SceneGPUCanvasContext, type SceneGPUDevice } from '../internal/gpu/platform.js';
import { transformPointMat4 } from '../internal/math/mat4.js';
import './define.js';
import '../joint/define.js';
import '../model/define.js';
import type { Vec3 } from '../internal/math/types.js';
import { Scene } from '../scene/scene.js';
import { SceneFrame } from './frame.js';

describe(SceneFrame.metadata.tag, () => {
  const fixtures: HTMLElement[] = [];
  let consoleError: MockInstance | undefined;
  let consoleWarn: MockInstance | undefined;

  afterEach(() => {
    fixtures.forEach(removeFixture);
    fixtures.length = 0;
    resetSceneTesting();
    consoleError?.mockRestore();
    consoleError = undefined;
    consoleWarn?.mockRestore();
    consoleWarn = undefined;
  });

  it('should define a layout-transparent coordinate frame', async () => {
    const frame = await createFrame();

    expect(customElements.get(Scene.metadata.tag)).toBe(Scene);
    expect(customElements.get(SceneFrame.metadata.tag)).toBe(SceneFrame);
    expect(frame.shadowRoot?.querySelector('slot')).toBeDefined();
    expect(getComputedStyle(frame).display).toBe('contents');
  });

  it('should use position and orientation attributes as one normalized static transform', async () => {
    const frame = await createFrame();
    frame.setAttribute('position', '[1,2,3]');
    frame.setAttribute('orientation', '[0,0,0,2]');
    await elementIsStable(frame);

    expect(frame.pose).toEqual({ position: [1, 2, 3], orientation: [0, 0, 0, 1] });
    expect(transformPointMat4(frame.getWorldMatrix(), [0, 0, 0])).toEqual([1, 2, 3]);
  });

  it('should isolate stored and returned poses from external mutation', async () => {
    const frame = await createFrame();
    const position: Vec3 = [1, 2, 3];
    frame.position = position;
    frame.orientation = [0, 0, 0, 2];
    position[0] = 99;
    const first = frame.pose;
    (first.position as Vec3)[1] = 99;

    expect(frame.pose).toEqual({ position: [1, 2, 3], orientation: [0, 0, 0, 1] });
  });

  it('should apply position and orientation assignments synchronously with partial defaults', async () => {
    const frame = await createFrame();
    frame.position = [4, 5, 6];
    expect(frame.pose).toEqual({ position: [4, 5, 6], orientation: [0, 0, 0, 1] });
    expect(transformPointMat4(frame.getWorldMatrix(), [0, 0, 0])).toEqual([4, 5, 6]);

    frame.position = null;
    frame.orientation = [0, 0, 1, 0];
    expect(frame.pose).toEqual({ position: [0, 0, 0], orientation: [0, 0, 1, 0] });

    frame.orientation = null;
    expect(frame.pose).toEqual({ position: [0, 0, 0], orientation: [0, 0, 0, 1] });
    expect([...frame.getWorldMatrix()]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it('should report invalid transforms once per error episode and recover', async () => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const frame = await createFrame();
    const errors: HTMLElementEventMap['nve-scene-error'][] = [];
    frame.addEventListener('nve-scene-error', event => errors.push(event));
    frame.position = [4, 5, 6];
    frame.orientation = [0, 0, 0, 1];

    Reflect.set(frame, 'position', [0, 0]);
    expect(() => frame.pose).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
    expect(() => frame.getWorldMatrix()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ bubbles: true, composed: true, cancelable: false });
    expect(errors[0]?.detail).toMatchObject({ code: 'frame-transform', element: frame, severity: 'error' });

    Reflect.set(frame, 'position', [0, 0]);
    expect(errors).toHaveLength(1);

    Reflect.set(frame, 'position', [0, 0, Number.NaN]);
    expect(() => frame.getWorldMatrix()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));

    frame.position = [1, 2, 3];
    expect(frame.pose).toEqual({ position: [1, 2, 3], orientation: [0, 0, 0, 1] });

    Reflect.set(frame, 'orientation', [0, 0, 0]);
    expect(() => frame.pose).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));

    frame.orientation = [0, 0, 0, 0];
    expect(() => frame.getWorldMatrix()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
    expect(errors).toHaveLength(2);
    expect(consoleError).toHaveBeenCalledTimes(2);

    frame.position = null;
    frame.orientation = null;
    expect(frame.pose).toEqual({ position: [0, 0, 0], orientation: [0, 0, 0, 1] });
    expect([...frame.getWorldMatrix()]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it('should keep the latest assignment across pending component updates', async () => {
    const frame = await createFrame();
    frame.setAttribute('position', '[1,0,0]');
    frame.position = [5, 0, 0];
    await elementIsStable(frame);
    expect(frame.pose).toEqual({ orientation: [0, 0, 0, 1], position: [5, 0, 0] });
  });

  it('should resolve identity without a pose', async () => {
    const frame = await createFrame();
    expect([...frame.getWorldMatrix()]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(frame.pose).toEqual({ position: [0, 0, 0], orientation: [0, 0, 0, 1] });
  });

  it('should not expose a pose setter method', async () => {
    const frame = await createFrame();
    expect('setPose' in frame).toBe(false);
  });

  it('should reject unexpected arguments during world-matrix resolution', async () => {
    const frame = await createFrame();
    expect(() => {
      Reflect.apply(frame.getWorldMatrix.bind(frame), frame, ['invalid']);
    }).toThrow(TypeError);
  });

  describe('owning scene integration', () => {
    beforeEach(() => {
      configureFakeWebGPU();
    });

    it('should submit a new scene snapshot when the current transform changes', async () => {
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene"><nve-scene-frame></nve-scene-frame></nve-scene>
      `);
      const frame = required(
        scene.querySelector<SceneFrame>(SceneFrame.metadata.tag),
        'Expected current transform frame.'
      );
      frame.position = [0, 0, 0];
      frame.orientation = [0, 0, 0, 1];
      gpu.resolveNextDevice();
      await scene.ready;

      const submissions = gpu.submissions.length;
      frame.position = [2, 0, 0];
      frame.orientation = [0, 0, 0, 1];
      await vi.waitFor(() => expect(gpu.submissions.length).toBeGreaterThan(submissions));
      expect(transformPointMat4(frame.getWorldMatrix(), [0, 0, 0])).toEqual([2, 0, 0]);
    });

    it('keeps precise point conversion while preserving the Float32 world-matrix API', async () => {
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Large coordinates">
          <nve-scene-frame id="origin" position="[1000000,0,0]">
            <nve-scene-frame id="detail" position="[0.01,0,0]"></nve-scene-frame>
          </nve-scene-frame>
        </nve-scene>
      `);
      const origin = required(scene.querySelector<SceneFrame>('#origin'), 'Expected origin frame.');
      const detail = required(scene.querySelector<SceneFrame>('#detail'), 'Expected detail frame.');
      await Promise.all([elementIsStable(origin), elementIsStable(detail)]);
      gpu.resolveNextDevice();
      await scene.ready;

      expect(detail.getWorldMatrix()).toBeInstanceOf(Float32Array);
      expect(detail.getWorldMatrix()[12]).toBe(1_000_000);
      expect(detail.getWorldPoint([0, 0, 0])?.[0]).toBeCloseTo(1_000_000.01, 6);
      expect(detail.getLocalPoint([1_000_000.01, 0, 0])?.[0]).toBeCloseTo(0, 6);

      origin.position = [2_000_000, 0, 0];
      const world = required(detail.getWorldPoint([0.02, 0, 0]), 'Expected precise world coordinates.');
      expect(world[0]).toBeCloseTo(2_000_000.03, 6);
      expect(detail.getLocalPoint(world)?.[0]).toBeCloseTo(0.02, 6);
    });

    it('should compose nested matrices and re-root a moved frame through transparent containers', async () => {
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene">
          <nve-scene-frame id="first" position="[1,0,0]" orientation="[0,0,1,0]">
            <div id="container"><nve-scene-frame id="child" position="[2,0,0]"></nve-scene-frame></div>
          </nve-scene-frame>
          <nve-scene-frame id="second" position="[10,0,0]"></nve-scene-frame>
        </nve-scene>
      `);
      const first = required(scene.querySelector<SceneFrame>('#first'), 'Expected first frame.');
      const container = required(scene.querySelector('#container'), 'Expected transparent container.');
      const child = required(scene.querySelector<SceneFrame>('#child'), 'Expected child frame.');
      const second = required(scene.querySelector<SceneFrame>('#second'), 'Expected second frame.');
      await Promise.all([elementIsStable(first), elementIsStable(child), elementIsStable(second)]);
      gpu.resolveNextDevice();
      await scene.ready;
      expect(transformPointMat4(child.getWorldMatrix(), [0, 0, 0])).toEqual([-1, 0, 0]);
      expect(child.getWorldPoint([0, 0, 0])).toEqual([-1, 0, 0]);

      const submissions = gpu.submissions.length;
      second.append(container);
      expect(child.getWorldPoint([0, 0, 0])).toEqual([12, 0, 0]);
      expect(child.getLocalPoint([12, 0, 0])).toEqual([0, 0, 0]);
      await elementIsStable(child);
      await vi.waitFor(() => expect(gpu.submissions.length).toBeGreaterThan(submissions));
      expect(transformPointMat4(child.getWorldMatrix(), [0, 0, 0])).toEqual([12, 0, 0]);

      container.remove();
      expect(child.getWorldPoint([0, 0, 0])).toBeNull();
      expect(child.getLocalPoint([12, 0, 0])).toBeNull();
      first.append(container);
      expect(child.getWorldPoint([0, 0, 0])).toEqual([-1, 0, 0]);
    });

    it('converts points immediately after nested frame pose changes and returns independent tuples', async () => {
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene">
          <nve-scene-frame id="parent" position="[1,2,0]" orientation="[0,0,0.70710678,0.70710678]">
            <nve-scene-frame id="child" position="[2,0,0]"></nve-scene-frame>
          </nve-scene-frame>
        </nve-scene>
      `);
      const parent = required(scene.querySelector<SceneFrame>('#parent'), 'Expected parent frame.');
      const child = required(scene.querySelector<SceneFrame>('#child'), 'Expected child frame.');
      await Promise.all([elementIsStable(parent), elementIsStable(child)]);
      gpu.resolveNextDevice();
      await scene.ready;

      const world = required(child.getWorldPoint([1, 0, 0]), 'Expected world coordinates.');
      const local = required(child.getLocalPoint(world), 'Expected local coordinates.');
      const expectedWorld = [expect.closeTo(1), expect.closeTo(5), expect.closeTo(0)];
      const expectedLocal = [expect.closeTo(1), expect.closeTo(0), expect.closeTo(0)];
      expect(world).toEqual(expectedWorld);
      expect(local).toEqual(expectedLocal);
      expect(child.getLocalPoint([Number.NaN, 0, 0])).toBeNull();
      expect(child.getWorldPoint([1, 0, 0])).not.toBe(world);
      expect(child.getLocalPoint(world)).not.toBe(local);
      expect(Object.isFrozen(world)).toBe(true);
      expect(Object.isFrozen(local)).toBe(true);

      parent.position = [3, 4, 0];
      expect(child.getWorldPoint([1, 0, 0])).toEqual([expect.closeTo(3), expect.closeTo(7), 0]);

      parent.orientation = [0, 0, 1, 0];
      expect(child.getWorldPoint([1, 0, 0])).toEqual([0, 4, 0]);
      expect(child.getLocalPoint([0, 4, 0])).toEqual([1, 0, 0]);
      expect(world).toEqual(expectedWorld);
      expect(local).toEqual(expectedLocal);
    });

    it('rejects world matrices and point conversions beneath an invalid ancestor and recovers the chain', async () => {
      consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene">
          <nve-scene-frame id="parent" name="parent" position="[1,0,0]">
            <nve-scene-frame id="child" name="child" position="[2,0,0]"></nve-scene-frame>
          </nve-scene-frame>
        </nve-scene>
      `);
      const parent = required(scene.querySelector<SceneFrame>('#parent'), 'Expected parent frame.');
      const child = required(scene.querySelector<SceneFrame>('#child'), 'Expected child frame.');
      await Promise.all([elementIsStable(parent), elementIsStable(child)]);
      gpu.resolveNextDevice();
      await scene.ready;

      expect(child.getWorldPoint([0, 0, 0])).toEqual([3, 0, 0]);
      Reflect.set(parent, 'position', [0, 0]);
      expect(child.getWorldPoint([0, 0, 0])).toBeNull();
      expect(child.getLocalPoint([3, 0, 0])).toBeNull();
      await elementIsStable(parent);
      expect(() => parent.getWorldMatrix()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
      expect(() => child.getWorldMatrix()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
      await vi.waitFor(() => expect(getNamedSceneFrame(scene, 'parent')).toBeUndefined());
      expect(getNamedSceneFrame(scene, 'child')).toBeUndefined();

      parent.position = [3, 0, 0];
      expect(child.getWorldPoint([0, 0, 0])).toEqual([5, 0, 0]);
      expect(child.getLocalPoint([5, 0, 0])).toEqual([0, 0, 0]);
      await elementIsStable(parent);
      expect(transformPointMat4(child.getWorldMatrix(), [0, 0, 0])).toEqual([5, 0, 0]);
      await vi.waitFor(() => expect(getNamedSceneFrame(scene, 'parent')).toBe(parent));
      expect(getNamedSceneFrame(scene, 'child')).toBe(child);
    });

    it('converts sensor points immediately after joint and named parent changes', async () => {
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Articulated sensor">
          <nve-scene-model position="[10,0,0]">
            <nve-scene-body name="base"></nve-scene-body>
            <nve-scene-body name="tool"></nve-scene-body>
            <nve-scene-joint
              name="lift"
              parent="base"
              child="tool"
              type="prismatic"
              axis="[0,0,1]"
              value="2"></nve-scene-joint>
            <nve-scene-frame frame="tool" position="[0,1,0]"></nve-scene-frame>
          </nve-scene-model>
        </nve-scene>
      `);
      const model = required(scene.querySelector('nve-scene-model'), 'Expected sensor model.');
      const sensor = required(scene.querySelector('nve-scene-frame'), 'Expected sensor frame.');
      await Promise.all([elementIsStable(model), elementIsStable(sensor)]);
      gpu.resolveNextDevice();
      await scene.ready;

      expect(sensor.getWorldPoint([0, 0, 1])).toEqual([10, 1, 3]);
      model.joints.set({ lift: 4 });
      expect(sensor.getWorldPoint([0, 0, 1])).toEqual([10, 1, 5]);
      expect(sensor.getLocalPoint([10, 1, 5])).toEqual([0, 0, 1]);

      sensor.frame = 'base';
      expect(sensor.getWorldPoint([0, 0, 1])).toEqual([10, 1, 1]);
      sensor.frame = 'tool';
      expect(sensor.getWorldPoint([0, 0, 1])).toEqual([10, 1, 5]);
    });

    it('should exclude duplicate names from lookup and recover each warning episode', async () => {
      consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene">
          <nve-scene-frame id="first" name="target" position="[1,0,0]"></nve-scene-frame>
          <nve-scene-frame id="second" name="target" position="[2,0,0]"></nve-scene-frame>
        </nve-scene>
      `);
      const first = required(scene.querySelector<SceneFrame>('#first'), 'Expected first named frame.');
      const second = required(scene.querySelector<SceneFrame>('#second'), 'Expected second named frame.');
      const errors: HTMLElementEventMap['nve-scene-error'][] = [];
      scene.addEventListener('nve-scene-error', event => errors.push(event));
      gpu.resolveNextDevice();
      await scene.ready;

      expect(errors).toHaveLength(2);
      expect(errors.map(event => event.detail)).toEqual([
        expect.objectContaining({ code: 'frame-name-duplicate', element: first, severity: 'warning' }),
        expect.objectContaining({ code: 'frame-name-duplicate', element: second, severity: 'warning' })
      ]);
      expect(errors[0]).toMatchObject({ bubbles: true, composed: true, cancelable: false });
      expect(getNamedSceneFrame(scene, 'target')).toBeUndefined();
      expect(transformPointMat4(first.getWorldMatrix(), [0, 0, 0])).toEqual([1, 0, 0]);
      expect(transformPointMat4(second.getWorldMatrix(), [0, 0, 0])).toEqual([2, 0, 0]);

      second.name = 'other';
      await elementIsStable(second);
      await vi.waitFor(() => expect(getNamedSceneFrame(scene, 'target')).toBe(first));

      second.name = 'target';
      await elementIsStable(second);
      await vi.waitFor(() => expect(errors).toHaveLength(4));
      second.remove();
      await vi.waitFor(() => expect(getNamedSceneFrame(scene, 'target')).toBe(first));
      expect(consoleWarn).toHaveBeenCalledTimes(4);
    });

    it('should trim frame names for lookup and canonical duplicate detection', async () => {
      consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { gpu, scene } = await createScene(html`
        <nve-scene aria-label="Scene">
          <nve-scene-frame id="trimmed" name=" robot " position="[1,0,0]"></nve-scene-frame>
        </nve-scene>
      `);
      const trimmed = scene.querySelector<SceneFrame>('#trimmed');
      if (!trimmed) throw new Error('Expected trimmed frame.');
      const errors: HTMLElementEventMap['nve-scene-error'][] = [];
      scene.addEventListener('nve-scene-error', event => errors.push(event));
      gpu.resolveNextDevice();
      await scene.ready;

      expect(getNamedSceneFrame(scene, 'robot')).toBe(trimmed);
      expect(getNamedSceneFrame(scene, ' robot ')).toBe(trimmed);

      const duplicate = document.createElement(SceneFrame.metadata.tag) as SceneFrame;
      duplicate.name = 'robot';
      scene.append(duplicate);
      await elementIsStable(duplicate);
      await vi.waitFor(() => expect(getNamedSceneFrame(scene, 'robot')).toBeUndefined());
      expect(errors.map(event => event.detail)).toEqual([
        expect.objectContaining({ code: 'frame-name-duplicate', element: trimmed, severity: 'warning' }),
        expect.objectContaining({ code: 'frame-name-duplicate', element: duplicate, severity: 'warning' })
      ]);
      expect(consoleWarn).toHaveBeenCalledTimes(2);
    });

    it('should isolate named lookup and world transforms at nested scene boundaries', async () => {
      const { gpu, scene: outer } = await createScene(html`
        <nve-scene id="outer" aria-label="Outer scene">
          <nve-scene-frame id="outer-frame" name="shared" position="[10,0,0]">
            <nve-scene id="inner" aria-label="Inner scene">
              <nve-scene-frame id="inner-frame" name="shared" position="[2,0,0]"></nve-scene-frame>
            </nve-scene>
          </nve-scene-frame>
        </nve-scene>
      `);
      const inner = required(outer.querySelector<Scene>('#inner'), 'Expected nested scene.');
      const outerFrame = required(outer.querySelector<SceneFrame>('#outer-frame'), 'Expected outer frame.');
      const innerFrame = required(outer.querySelector<SceneFrame>('#inner-frame'), 'Expected inner frame.');
      await Promise.all([elementIsStable(inner), elementIsStable(outerFrame), elementIsStable(innerFrame)]);
      gpu.resolveNextDevice();
      await Promise.all([outer.ready, inner.ready]);

      expect(getNamedSceneFrame(outer, 'shared')).toBe(outerFrame);
      expect(getNamedSceneFrame(inner, 'shared')).toBe(innerFrame);
      expect(transformPointMat4(innerFrame.getWorldMatrix(), [0, 0, 0])).toEqual([2, 0, 0]);
    });
  });

  async function createFrame(): Promise<SceneFrame> {
    const fixture = await createFixture(html`<nve-scene-frame></nve-scene-frame>`);
    fixtures.push(fixture);
    const frame = required(fixture.querySelector<SceneFrame>(SceneFrame.metadata.tag), 'Expected frame fixture.');
    await elementIsStable(frame);
    return frame;
  }

  async function createScene(template: ReturnType<typeof html>): Promise<{ gpu: FakeGPU; scene: Scene }> {
    const gpu = activeFakeGPU;
    if (!gpu) {
      throw new Error('Fake WebGPU must be configured before creating a scene.');
    }
    const fixture = await createFixture(template);
    fixtures.push(fixture);
    const scene = required(fixture.querySelector<Scene>(Scene.metadata.tag), 'Expected scene fixture.');
    await elementIsStable(scene);
    return { gpu, scene };
  }
});

interface FakeGPU {
  readonly submissions: unknown[][];
  resolveNextDevice(): void;
}

let activeFakeGPU: FakeGPU | undefined;

function configureFakeWebGPU(): FakeGPU {
  const submissions: unknown[][] = [];
  const pendingDevices: Array<(device: SceneGPUDevice) => void> = [];
  configureSceneTesting({
    requestAdapter: async () => ({ requestDevice: () => new Promise(resolve => pendingDevices.push(resolve)) }),
    getPreferredCanvasFormat: () => 'bgra8unorm',
    getCanvasContext: () => createFakeContext(),
    getDevicePixelRatio: () => 1,
    now: () => 0
  });
  activeFakeGPU = {
    submissions,
    resolveNextDevice() {
      const resolve = pendingDevices.shift();
      if (!resolve) {
        throw new Error('No Scene device request is pending.');
      }
      resolve(createFakeDevice(submissions));
    }
  };
  return activeFakeGPU;
}

function createFakeContext(): SceneGPUCanvasContext {
  return {
    configure: () => undefined,
    unconfigure: () => undefined,
    getCurrentTexture: () => ({ createView: () => ({}) })
  };
}

function createFakeDevice(submissions: unknown[][]): SceneGPUDevice {
  return {
    lost: new Promise(() => undefined),
    queue: { submit: commandBuffers => submissions.push([...commandBuffers]) },
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ end: () => undefined }),
      finish: () => ({})
    }),
    destroy: () => undefined
  };
}
