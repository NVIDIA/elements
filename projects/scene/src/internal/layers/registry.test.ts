// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { SceneCubes } from '../../cubes/cubes.js';
import { SceneLines } from '../../lines/lines.js';
import { SceneMesh } from '../../mesh/mesh.js';
import { getSceneLayerKind, isStreamSceneLayerKind, SCENE_LAYER_SELECTOR, SCENE_SHAPE_TAG } from './registry.js';

describe('scene layer registry', () => {
  it('classifies public component metadata and selects renderable layers without shapes or unknown tags', () => {
    expect(getSceneLayerKind(SceneCubes.metadata.tag)).toBe('marker');
    expect(getSceneLayerKind(SceneMesh.metadata.tag)).toBe('mesh');
    expect(getSceneLayerKind(SceneLines.metadata.tag)).toBe('line');
    expect(isStreamSceneLayerKind('line')).toBe(true);
    expect(isStreamSceneLayerKind('mesh')).toBe(false);
    const host = document.createElement('div');
    host.append(
      document.createElement(SceneCubes.metadata.tag),
      document.createElement(SCENE_SHAPE_TAG),
      document.createElement('nve-scene-unknown')
    );
    expect(host.querySelectorAll(SCENE_LAYER_SELECTOR)).toHaveLength(1);
    expect(getSceneLayerKind(SCENE_SHAPE_TAG)).toBeUndefined();
    expect(getSceneLayerKind('nve-scene-unknown')).toBeUndefined();
    const tags = SCENE_LAYER_SELECTOR.split(',');
    expect(new Set(tags).size).toBe(tags.length);
  });
});
