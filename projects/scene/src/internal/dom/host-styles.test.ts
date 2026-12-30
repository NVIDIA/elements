// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { SceneAxes } from '../../axes/axes.js';
import '../../axes/define.js';
import '../../frame/define.js';
import { SceneFrame } from '../../frame/frame.js';
import { createSceneHostStyles } from './host-styles.js';

describe(createSceneHostStyles.name, () => {
  it('provides the same host styling in separate component style arrays', () => {
    expect(SceneAxes.styles).not.toBe(SceneFrame.styles);
    expect(SceneAxes.styles.map(style => style.cssText)).toEqual(SceneFrame.styles.map(style => style.cssText));
  });
});
