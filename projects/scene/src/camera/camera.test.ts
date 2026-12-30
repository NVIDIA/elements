// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LitElement } from 'lit';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { SCENE_CAMERA_PROPERTY_BEHAVIORS, getCameraContribution } from '../internal/composition/camera/behavior.js';
import type { CameraConfiguration, SceneCameraBehavior } from '../internal/composition/camera/configuration.js';
import { SceneCamera } from './camera.js';
import './define.js';

describe(SceneCamera.metadata.tag, () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to a static pose behavior', () => {
    const camera = createCamera();
    expectTypeOf<Omit<SceneCamera, keyof LitElement>>().toEqualTypeOf<CameraConfiguration>();
    expect(customElements.get(SceneCamera.metadata.tag)).toBe(SceneCamera);
    expect(getCameraContribution(camera)).toEqual({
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
    expect(camera.behavior).toBe('pose');
  });

  it('configures follow and top contributions without changing elements', () => {
    const camera = createCamera('follow');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(getCameraContribution(camera)).toBeNull();

    camera.frame = ' robot ';
    camera.followMode = 'pose';
    expect(getCameraContribution(camera)).toEqual({
      followMode: 'pose',
      frame: 'robot',
      kind: 'follow'
    });

    camera.behavior = 'top';
    expect(getCameraContribution(camera)).toEqual({
      kind: 'top',
      offset: { distance: 40, polarAngle: 0, azimuth: 0 },
      projection: { mode: 'orthographic', frustumHeight: 40, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });
  });

  it('validates the orbit pose and limits and restores defaults after attributes are removed', () => {
    const camera = createCamera('orbit');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.setAttribute('distance', '4');
    camera.setAttribute('polar-angle', '0.5');
    camera.setAttribute('azimuth', '1');
    camera.setAttribute('min-distance', '4');
    camera.setAttribute('max-distance', '4');
    expect(getCameraContribution(camera)).toMatchObject({
      maxDistance: 4,
      minDistance: 4,
      offset: { distance: 4, polarAngle: 0.5, azimuth: 1 },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });

    camera.setAttribute('min-distance', 'invalid');
    expect(getCameraContribution(camera)).toBeNull();
    camera.minDistance = -1;
    expect(getCameraContribution(camera)).toBeNull();
    camera.minDistance = 5;
    camera.maxDistance = 4;
    expect(getCameraContribution(camera)).toBeNull();

    camera.minDistance = 0.5;
    camera.maxDistance = 200;
    camera.distance = 0;
    expect(getCameraContribution(camera)).toBeNull();
    camera.distance = 12;
    camera.polarAngle = Math.PI + 1;
    expect(getCameraContribution(camera)).toBeNull();
    camera.polarAngle = Math.PI / 4;
    camera.azimuth = Number.NaN;
    expect(getCameraContribution(camera)).toBeNull();

    camera.removeAttribute('distance');
    camera.removeAttribute('polar-angle');
    camera.removeAttribute('azimuth');
    camera.removeAttribute('min-distance');
    camera.removeAttribute('max-distance');
    expect(getCameraContribution(camera)).toMatchObject({
      maxDistance: 200,
      minDistance: 0.5,
      offset: { distance: 12, polarAngle: Math.PI / 4, azimuth: -Math.PI / 2 },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.01, far: 10_000 },
      target: { position: [0, 0, 0], heading: 0 }
    });
  });

  it('validates authoritative orbit target and projection properties', () => {
    const camera = createCamera('orbit');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.setAttribute('projection', 'orthographic');
    expect(camera.projection).toBe('orthographic');
    camera.setAttribute('projection', 'unsupported');
    expect(camera.projection).toBe('perspective');
    camera.target = [1, 2, 3];
    camera.heading = 0.25;
    camera.projection = 'orthographic';
    camera.frustumHeight = 8;
    expect(getCameraContribution(camera)).toMatchObject({
      projection: { mode: 'orthographic', frustumHeight: 8, near: 0.01, far: 10_000 },
      target: { position: [1, 2, 3], heading: 0.25 }
    });

    Reflect.set(camera, 'target', [1, 2]);
    expect(getCameraContribution(camera)).toBeNull();
    Reflect.set(camera, 'target', [1, 2, Number.NaN]);
    expect(getCameraContribution(camera)).toBeNull();
    camera.target = [1, 2, 3];
    camera.heading = Number.NaN;
    expect(getCameraContribution(camera)).toBeNull();
    camera.heading = 0;
    camera.frustumHeight = 0;
    expect(getCameraContribution(camera)).toBeNull();
    camera.projection = 'perspective';
    camera.verticalFieldOfView = Math.PI;
    expect(getCameraContribution(camera)).toBeNull();
  });

  it('validates follow configuration and normalizes follow mode', () => {
    const camera = createCamera('follow');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    expect(getCameraContribution(camera)).toBeNull();
    expect(errors[0]?.detail).toMatchObject({ code: 'frame-unresolved', element: camera });

    camera.frame = ' robot ';
    camera.setAttribute('follow-mode', 'unsupported');
    expect(camera.followMode).toBe('position');
    expect(getCameraContribution(camera)).toEqual({ kind: 'follow', frame: 'robot', followMode: 'position' });
    camera.setAttribute('follow-mode', 'pose');
    expect(camera.followMode).toBe('pose');
    camera.removeAttribute('follow-mode');
    expect(camera.followMode).toBe('position');
  });

  it('validates top altitude and recovers by property', () => {
    const camera = createCamera('top');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    camera.altitude = Number.NaN;
    expect(getCameraContribution(camera)).toBeNull();
    expect(errors[0]?.detail).toMatchObject({ code: 'camera-range', element: camera });
    camera.altitude = -1;
    expect(getCameraContribution(camera)).toBeNull();
    camera.altitude = 12;
    expect(getCameraContribution(camera)).toMatchObject({ offset: { distance: 12 }, kind: 'top' });
  });

  it('separates top altitude and orthographic extent', () => {
    const camera = createCamera('top');
    camera.altitude = 30;
    camera.frustumHeight = 24;
    expect(getCameraContribution(camera)).toMatchObject({
      offset: { distance: 30 },
      projection: { frustumHeight: 24, mode: 'orthographic' }
    });

    camera.setAttribute('altitude', '80');
    camera.setAttribute('frustum-height', '12');
    expect(getCameraContribution(camera)).toMatchObject({
      offset: { distance: 80 },
      projection: { frustumHeight: 12, mode: 'orthographic' }
    });

    camera.removeAttribute('altitude');
    camera.removeAttribute('frustum-height');
    expect(getCameraContribution(camera)).toMatchObject({
      offset: { distance: 40 },
      projection: { frustumHeight: 40, mode: 'orthographic' }
    });

    camera.frustumHeight = 0;
    expect(getCameraContribution(camera)).toBeNull();
  });

  it('tracks JavaScript assignments equal to defaults as explicit author intent', () => {
    const camera = createCamera('follow');
    const errors: CustomEvent[] = [];
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));

    getCameraContribution(camera);
    expect(errors).toHaveLength(1);
    errors.length = 0;
    camera.verticalFieldOfView = Math.PI / 4;
    getCameraContribution(camera);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.detail).toMatchObject({ code: 'camera-property-inactive', severity: 'warning' });
  });

  it('normalizes direct pose quaternions and validates clipping', () => {
    const camera = createCamera('pose');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.position = [1, 2, 3];
    camera.orientation = [0, 0, 0, 2];
    camera.near = 0.5;
    camera.far = 50;
    expect(getCameraContribution(camera)).toEqual({
      frame: '',
      kind: 'pose',
      pose: { position: [1, 2, 3], orientation: [0, 0, 0, 1] },
      projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.5, far: 50 }
    });

    camera.orientation = [0, 0, 0, 0];
    expect(getCameraContribution(camera)).toBeNull();
    camera.orientation = [0, 0, 0, 1];
    camera.near = 0;
    expect(getCameraContribution(camera)).toBeNull();
    camera.near = 10;
    camera.far = 10;
    expect(getCameraContribution(camera)).toBeNull();
    camera.far = 100;
    expect(getCameraContribution(camera)?.kind).toBe('pose');
  });

  it('treats disabled as a presence attribute for every behavior', () => {
    const camera = createCamera('follow');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getCameraContribution(camera);
    camera.setAttribute('disabled', 'false');
    expect(camera.disabled).toBe(true);
    expect(getCameraContribution(camera)).toBeNull();

    camera.behavior = 'top';
    camera.removeAttribute('disabled');
    expect(camera.disabled).toBe(false);
    expect(getCameraContribution(camera)?.kind).toBe('top');
  });

  it('clears inactive diagnostics when behavior changes', () => {
    const camera = createCamera('top');
    const errors: string[] = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    camera.addEventListener('nve-scene-error', ({ detail }) => {
      if (detail.severity === 'error') errors.push(detail.code);
    });
    camera.altitude = 0;
    expect(getCameraContribution(camera)).toBeNull();

    camera.behavior = 'orbit';
    expect(getCameraContribution(camera)?.kind).toBe('orbit');

    camera.behavior = 'top';
    expect(getCameraContribution(camera)).toBeNull();
    camera.behavior = 'follow';
    expect(getCameraContribution(camera)).toBeNull();
    camera.behavior = 'orbit';
    expect(getCameraContribution(camera)?.kind).toBe('orbit');
    camera.behavior = 'follow';
    expect(getCameraContribution(camera)).toBeNull();

    expect(errors).toEqual(['camera-range', 'camera-range', 'frame-unresolved', 'frame-unresolved']);
  });

  function createCamera(behavior?: SceneCameraBehavior): SceneCamera {
    const camera = document.createElement('nve-scene-camera');
    if (behavior !== undefined) camera.setAttribute('behavior', behavior);
    return camera;
  }
});
