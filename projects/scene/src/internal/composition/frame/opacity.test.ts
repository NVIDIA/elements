// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { registerSceneRenderNotifications } from '../scene/notifications.js';
import { getLocalOpacity, opacityConverter, setLocalOpacity } from './opacity.js';

describe('frame opacity', () => {
  it('defaults absent or blank attributes to full opacity', () => {
    expect(opacityConverter.fromAttribute(null)).toBe(1);
    expect(opacityConverter.fromAttribute('')).toBe(1);
    expect(opacityConverter.fromAttribute(' ')).toBe(1);
  });

  it('parses numeric attributes and preserves nonnumeric input for normalization', () => {
    expect(opacityConverter.fromAttribute(' 0.25 ')).toBe(0.25);
    expect(opacityConverter.fromAttribute('0')).toBe(0);
    expect(opacityConverter.fromAttribute('invalid')).toBeNaN();
  });

  it('clamps numeric opacity to the unit interval', () => {
    const frame = document.createElement('div');
    setLocalOpacity(frame, -1);
    expect(getLocalOpacity(frame)).toBe(0);
    setLocalOpacity(frame, 0.25);
    expect(getLocalOpacity(frame)).toBe(0.25);
    setLocalOpacity(frame, 2);
    expect(getLocalOpacity(frame)).toBe(1);
  });

  it('restores full opacity for nonfinite values', () => {
    const frame = document.createElement('div');
    setLocalOpacity(frame, 0.5);
    setLocalOpacity(frame, Infinity);
    expect(getLocalOpacity(frame)).toBe(1);
    setLocalOpacity(frame, 0.5);
    setLocalOpacity(frame, NaN);
    expect(getLocalOpacity(frame)).toBe(1);
  });

  it('notifies the owning scene when the effective opacity changes', () => {
    const scene = document.createElement('nve-scene');
    const frame = document.createElement('div');
    scene.append(frame);
    const update = vi.fn();
    const unregister = registerSceneRenderNotifications(scene, update);

    expect(getLocalOpacity(frame)).toBe(1);
    setLocalOpacity(frame, 0.5);
    setLocalOpacity(frame, 0.5);
    setLocalOpacity(frame, 1);
    setLocalOpacity(frame, NaN);
    unregister();

    expect(getLocalOpacity(frame)).toBe(1);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenNthCalledWith(1, frame, 'render');
    expect(update).toHaveBeenNthCalledWith(2, frame, 'render');
  });
});
