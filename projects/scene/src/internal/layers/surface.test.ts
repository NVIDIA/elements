// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { Registration } from '../structures/registration.js';
import { surfaceControls, type SurfaceState } from './surface.js';

describe(surfaceControls.name, () => {
  it('observes one child list across repeated setup, teardown and reattachment', async () => {
    const states = new Registration<HTMLElement, SurfaceState>('Expected a surface');
    const layer = document.createElement('div');
    const changed = vi.fn();
    const validate = vi.fn();
    states.set(layer, { shading: 'lit' });
    const controls = surfaceControls(states, validate, changed);
    controls.connect(layer);
    controls.connect(layer);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(changed).not.toHaveBeenCalled();
    layer.append(document.createElement('div'));
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    controls.disconnect(layer);
    changed.mockClear();
    layer.replaceChildren();
    await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
    controls.connect(layer);
    layer.append(document.createElement('div'));
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    controls.disconnect(layer);
  });
});
