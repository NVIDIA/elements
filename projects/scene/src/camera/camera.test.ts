// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { SCENE_CAMERA_PROPERTY_BEHAVIORS, sceneCameraController } from '../internal/composition/camera/behavior.js';
import type { SceneCameraBehavior } from '../internal/composition/camera/configuration.js';
import { SceneCamera } from './camera.js';
import './define.js';

describe(SceneCamera.metadata.tag, () => {
  const fixtures: HTMLElement[] = [];

  afterEach(() => {
    fixtures.forEach(removeFixture);
    fixtures.length = 0;
    vi.restoreAllMocks();
  });

  it('defaults to a static pose behavior', async () => {
    const camera = await createCamera();
    expect(customElements.get(SceneCamera.metadata.tag)).toBe(SceneCamera);
    expect(sceneCameraController.getContribution(camera)).toEqual({
      fields: ['pose', 'projection'],
      frame: '',
      kind: 'pose',
      pose: { position: [0, 0, 0], orientation: [0, 0, 0, 1] },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.01, far: 10_000 }
    });
    expect(camera.behavior).toBe('pose');
    expect('applyCameraRuntimeWrite' in camera).toBe(false);
    expect('cameraInputRevision' in camera).toBe(false);
    expect('isCameraInputExplicit' in camera).toBe(false);
    expect(Object.isFrozen(SCENE_CAMERA_PROPERTY_BEHAVIORS)).toBe(true);
    expect(Object.values(SCENE_CAMERA_PROPERTY_BEHAVIORS).every(Object.isFrozen)).toBe(true);

    camera.setAttribute('behavior', 'unsupported');
    await elementIsStable(camera);
    expect(camera.behavior).toBe('pose');
  });

  it('configures follow and top contributions without changing elements', async () => {
    const camera = await createCamera('follow');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    camera.frame = ' robot ';
    camera.followMode = 'pose';
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toEqual({
      fields: ['target.position', 'target.heading'],
      followMode: 'pose',
      frame: 'robot',
      kind: 'follow'
    });

    camera.behavior = 'top';
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toEqual({
      fields: [
        'target.position',
        'target.heading',
        'offset.distance',
        'offset.polarAngle',
        'offset.azimuth',
        'projection'
      ],
      kind: 'top',
      offset: { distance: 40, polarAngle: 0, azimuth: 0 },
      projection: { mode: 'orthographic', frustumHeight: 40, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });
  });

  it('validates the orbit pose and limits and restores defaults after attributes are removed', async () => {
    const camera = await createCamera('orbit');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.setAttribute('distance', '4');
    camera.setAttribute('polar-angle', '0.5');
    camera.setAttribute('azimuth', '1');
    camera.setAttribute('min-distance', '4');
    camera.setAttribute('max-distance', '4');
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      maxDistance: 4,
      minDistance: 4,
      offset: { distance: 4, polarAngle: 0.5, azimuth: 1 },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });

    camera.setAttribute('min-distance', 'invalid');
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.minDistance = -1;
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.minDistance = 5;
    camera.maxDistance = 4;
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    camera.minDistance = 0.5;
    camera.maxDistance = 200;
    camera.distance = 0;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.distance = 12;
    camera.polarAngle = Math.PI + 1;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.polarAngle = Math.PI / 4;
    camera.azimuth = Number.NaN;
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    camera.removeAttribute('distance');
    camera.removeAttribute('polar-angle');
    camera.removeAttribute('azimuth');
    camera.removeAttribute('min-distance');
    camera.removeAttribute('max-distance');
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      maxDistance: 200,
      minDistance: 0.5,
      offset: { distance: 12, polarAngle: Math.PI / 4, azimuth: -Math.PI / 2 },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });
  });

  it('validates authoritative orbit target and projection properties', async () => {
    const camera = await createCamera('orbit');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.setAttribute('projection', 'orthographic');
    await elementIsStable(camera);
    expect(camera.projection).toBe('orthographic');
    camera.setAttribute('projection', 'unsupported');
    await elementIsStable(camera);
    expect(camera.projection).toBe('perspective');
    camera.target = [1, 2, 3];
    camera.heading = 0.25;
    camera.projection = 'orthographic';
    camera.frustumHeight = 8;
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      projection: { mode: 'orthographic', frustumHeight: 8, near: 0.01, far: 10_000 },
      target: { position: [1, 2, 3], heading: 0.25 }
    });

    Reflect.set(camera, 'target', [1, 2]);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    Reflect.set(camera, 'target', [1, 2, Number.NaN]);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.target = [1, 2, 3];
    camera.heading = Number.NaN;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.heading = 0;
    camera.frustumHeight = 0;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.projection = 'perspective';
    camera.verticalFieldOfView = Math.PI;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
  });

  it('validates follow configuration and normalizes follow mode', async () => {
    const camera = await createCamera('follow');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    expect(errors[0]?.detail).toMatchObject({ code: 'frame-unresolved', element: camera });

    camera.frame = 'robot';
    camera.setAttribute('follow-mode', 'unsupported');
    await elementIsStable(camera);
    expect(camera.followMode).toBe('position');
    expect(sceneCameraController.getContribution(camera)?.fields).toEqual(['target.position']);
    camera.setAttribute('follow-mode', 'pose');
    await elementIsStable(camera);
    expect(camera.followMode).toBe('pose');
    camera.removeAttribute('follow-mode');
    await elementIsStable(camera);
    expect(camera.followMode).toBe('position');
  });

  it('validates top altitude and recovers by property', async () => {
    const camera = await createCamera('top');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    camera.altitude = Number.NaN;
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    expect(errors[0]?.detail).toMatchObject({ code: 'camera-range', element: camera });
    camera.altitude = -1;
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.altitude = 12;
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toMatchObject({ offset: { distance: 12 }, kind: 'top' });
  });

  it('separates top altitude and orthographic extent', async () => {
    const camera = await createCamera('top');
    camera.altitude = 30;
    camera.frustumHeight = 24;
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      offset: { distance: 30 },
      projection: { frustumHeight: 24, mode: 'orthographic' }
    });

    camera.setAttribute('altitude', '80');
    camera.setAttribute('frustum-height', '12');
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      offset: { distance: 80 },
      projection: { frustumHeight: 12, mode: 'orthographic' }
    });

    camera.removeAttribute('altitude');
    camera.removeAttribute('frustum-height');
    await elementIsStable(camera);
    expect(sceneCameraController.getContribution(camera)).toMatchObject({
      offset: { distance: 40 },
      projection: { frustumHeight: 40, mode: 'orthographic' }
    });

    camera.frustumHeight = 0;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
  });

  it('tracks JavaScript assignments equal to defaults as explicit author intent', async () => {
    const camera = await createCamera('follow');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));

    sceneCameraController.getContribution(camera);
    expect(errors).toHaveLength(1);
    errors.length = 0;
    camera.verticalFieldOfView = Math.PI / 4;
    sceneCameraController.getContribution(camera);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.detail).toMatchObject({ code: 'camera-property-inactive', severity: 'warning' });
  });

  it('normalizes direct pose quaternions and validates clipping', async () => {
    const camera = await createCamera('pose');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.position = [1, 2, 3];
    camera.orientation = [0, 0, 0, 2];
    camera.near = 0.5;
    camera.far = 50;
    expect(sceneCameraController.getContribution(camera)).toEqual({
      fields: ['pose', 'projection'],
      frame: '',
      kind: 'pose',
      pose: { position: [1, 2, 3], orientation: [0, 0, 0, 1] },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.5, far: 50 }
    });

    camera.orientation = [0, 0, 0, 0];
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.orientation = [0, 0, 0, 1];
    camera.near = 0;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.near = 10;
    camera.far = 10;
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.far = 100;
    expect(sceneCameraController.getContribution(camera)?.kind).toBe('pose');
  });

  it('treats disabled as a presence attribute for every behavior', async () => {
    const camera = await createCamera('follow');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    sceneCameraController.getContribution(camera);
    camera.setAttribute('disabled', 'false');
    await elementIsStable(camera);
    expect(camera.disabled).toBe(true);
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    camera.behavior = 'top';
    camera.removeAttribute('disabled');
    await elementIsStable(camera);
    expect(camera.disabled).toBe(false);
    expect(sceneCameraController.getContribution(camera)?.kind).toBe('top');
  });

  it('clears inactive diagnostics when behavior changes', async () => {
    const camera = await createCamera('top');
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', ({ detail }) => {
      if (detail.severity === 'error') errors.push(detail.code);
    });
    camera.altitude = 0;
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    camera.behavior = 'orbit';
    expect(sceneCameraController.getContribution(camera)?.kind).toBe('orbit');

    camera.behavior = 'top';
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.behavior = 'follow';
    expect(sceneCameraController.getContribution(camera)).toBeNull();
    camera.behavior = 'orbit';
    expect(sceneCameraController.getContribution(camera)?.kind).toBe('orbit');
    camera.behavior = 'follow';
    expect(sceneCameraController.getContribution(camera)).toBeNull();

    expect(errors).toEqual(['camera-range', 'camera-range', 'frame-unresolved', 'frame-unresolved']);
  });

  async function createCamera(behavior?: SceneCameraBehavior): Promise<SceneCamera> {
    const template =
      behavior === undefined
        ? html`<nve-scene-camera></nve-scene-camera>`
        : html`<nve-scene-camera behavior=${behavior}></nve-scene-camera>`;
    const fixture = await createFixture(template);
    fixtures.push(fixture);
    const camera = fixture.querySelector<SceneCamera>(SceneCamera.metadata.tag);
    if (!camera) throw new Error('Expected scene camera.');
    await elementIsStable(camera);
    return camera;
  }
});
