// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { SceneCamera } from '../../../camera/camera.js';
import '../../../camera/define.js';
import { getCameraContribution, setCameraRuntimeProperties } from './behavior.js';
import { cameraInput } from './input.js';

describe('camera behavior contributions', () => {
  it('validates orbit ranges and allows recovery after a disabled contribution', () => {
    const camera = new SceneCamera();
    camera.behavior = 'orbit';
    expect(getCameraContribution(camera)).toMatchObject({ kind: 'orbit' });
    camera.distance = -1;
    expect(getCameraContribution(camera)).toBeNull();
    camera.distance = 10;
    camera.disabled = true;
    expect(getCameraContribution(camera)).toBeNull();
    camera.disabled = false;
    expect(getCameraContribution(camera)?.kind).toBe('orbit');
  });

  it('keeps navigation writes from becoming authored input overrides', () => {
    const camera = new SceneCamera();
    setCameraRuntimeProperties(camera, { distance: 12 });
    expect(camera.distance).toBe(12);
    expect(cameraInput(camera).isExplicit('distance')).toBe(false);
    camera.distance = 13;
    expect(cameraInput(camera).isExplicit('distance')).toBe(true);
  });
});
