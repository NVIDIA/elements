// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { SceneAxes } from '../../axes/axes.js';
import '../../axes/define.js';
import { SceneLabels } from '../../labels/labels.js';
import '../../labels/define.js';

describe('frame and opacity on scene layers', () => {
  it('tracks inherited attributes independently on axes and labels', () => {
    const first = new SceneAxes();
    const second = new SceneLabels();
    first.setAttribute('frame', 'robot/tool');
    first.setAttribute('opacity', '0.25');
    expect(first.frame).toBe('robot/tool');
    expect(first.opacity).toBe(0.25);
    expect(second.frame).toBeNull();
    expect(second.opacity).toBe(1);
    second.frame = 'other';
    second.opacity = 0.75;
    first.removeAttribute('frame');
    first.removeAttribute('opacity');
    expect(first.frame).toBeNull();
    expect(first.opacity).toBe(1);
    expect(second.frame).toBe('other');
    expect(second.opacity).toBe(0.75);
  });
});
