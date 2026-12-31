// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { SceneShading } from '@nvidia-elements/scene';
import '@nvidia-elements/scene/arrows/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/cones/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/cylinders/define.js';
import '@nvidia-elements/scene/heightfield/define.js';
import '@nvidia-elements/scene/mesh/define.js';
import '@nvidia-elements/scene/polygon/define.js';
import '@nvidia-elements/scene/pyramids/define.js';
import '@nvidia-elements/scene/spheres/define.js';

import type { MarkerLayerRenderData } from '../../layers/markers/layer-state.js';
import type { MeshRenderData } from '../../layers/mesh/render-data.js';
import { SceneContent } from './content.js';
import { registerSceneRenderNotifications } from './notifications.js';

describe('surface shading', () => {
  it('keeps polygon overlays unlit and defaults other surfaces to lit', () => {
    expectTypeOf<SceneShading>().toEqualTypeOf<'lit' | 'unlit'>();
    for (const tag of [
      'nve-scene-arrows',
      'nve-scene-cubes',
      'nve-scene-cones',
      'nve-scene-cylinders',
      'nve-scene-pyramids',
      'nve-scene-spheres',
      'nve-scene-body',
      'nve-scene-mesh',
      'nve-scene-heightfield',
      'nve-scene-polygon'
    ] as const) {
      const layer = document.createElement(tag);
      expectTypeOf(layer.shading).toEqualTypeOf<SceneShading>();
      const initial = tag === 'nve-scene-polygon' ? 'unlit' : 'lit';
      const alternate = initial === 'lit' ? 'unlit' : 'lit';
      expect(layer.shading, tag).toBe(initial);
      layer.setAttribute('shading', alternate);
      expect(layer.shading).toBe(alternate);
      layer.removeAttribute('shading');
      expect(layer.shading).toBe(initial);
      layer.shading = alternate;
      expect(layer.shading).toBe(alternate);
      layer.setAttribute('shading', 'invalid');
      expect(layer.shading).toBe(initial);
      layer.shading = alternate;
      Reflect.set(layer, 'shading', {});
      expect(layer.shading).toBe(initial);
    }
  });

  it('changes the next render snapshot without republishing or mutating the previous one', () => {
    const host = document.createElement('nve-scene');
    const cube = document.createElement('nve-scene-cubes');
    cube.setAttribute('source', '[{"position":[1,2,3],"featureId":42}]');
    const mesh = document.createElement('nve-scene-mesh');
    mesh.geometry = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) };
    const body = document.createElement('nve-scene-body');
    body.geometry = [{ type: 'cube' }];
    const terrain = document.createElement('nve-scene-heightfield');
    terrain.grid = { columns: 2, rows: 2, spacing: 1, heights: new Float32Array(4) };
    const polygon = document.createElement('nve-scene-polygon');
    polygon.geometry = {
      outer: [
        [0, 0],
        [1, 0],
        [0, 1]
      ]
    };
    host.append(cube, mesh, body, terrain, polygon);
    const content = new SceneContent(host);
    content.refresh();
    const snapshot = () =>
      content.compileRenderItems().map(item => {
        if (item.type !== 'marker' && item.type !== 'mesh') throw new Error('Expected a surface');
        return item.data;
      });
    const before = snapshot();
    const notify = vi.fn();
    const release = registerSceneRenderNotifications(host, notify);
    try {
      for (const layer of [cube, mesh, body, terrain, polygon]) {
        const mode = layer === polygon ? 'lit' : 'unlit';
        layer.shading = mode;
        layer.shading = mode;
      }
      expect(notify).toHaveBeenCalledTimes(5);
      const after = snapshot();
      expect(before.map(data => data.shading)).toEqual(['lit', 'lit', 'lit', 'lit', 'unlit']);
      expect(after.map(data => data.shading)).toEqual(['unlit', 'unlit', 'unlit', 'unlit', 'lit']);
      for (const [index, data] of after.entries()) {
        expect(data.ready).toBe(true);
        expectRetainedGeometry(data, before[index]);
      }
    } finally {
      release();
    }
  });
});

type SurfaceSnapshot = MarkerLayerRenderData | MeshRenderData;

function expectRetainedGeometry(data: SurfaceSnapshot, previous: SurfaceSnapshot | undefined): void {
  if (!previous) throw new Error('Expected a previous surface snapshot.');
  if ('positions' in data && 'positions' in previous) {
    expect(data.positions).toBe(previous.positions);
    expect(data.heightfield?.heights).toBe(previous.heightfield?.heights);
    expect(data.geometryUploads).toEqual({});
    expect(data.geometryVersions).toEqual(previous.geometryVersions);
    expect(data.topologyVersion).toBe(previous.topologyVersion);
  } else if ('bytes' in data && 'bytes' in previous) {
    expect(data.uploadRanges).toEqual([]);
    expect(data.bytes).toBe(previous.bytes);
    expect(data.version).toBe(previous.version);
  } else throw new Error('Expected the same type of surface.');
}
