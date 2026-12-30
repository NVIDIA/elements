// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { requiredAt } from '../../../../test/values.js';
import { markerLayers } from '../markers/layer-state.js';
import { polygonLayers } from './layer-state.js';
import type { PolygonGeometry } from './types.js';

function layer(): HTMLElement {
  const element = document.createElement('div');
  markerLayers.register(element, 'cube');
  polygonLayers.register(element, [1, 1, 1, 1]);
  return element;
}
describe('polygon layer state', () => {
  it('captures producer coordinates and changes color without rebuilding topology', () => {
    const element = layer();
    const outer: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1]
    ];
    const geometry: PolygonGeometry = { outer };
    polygonLayers.setGeometry(element, geometry);
    expect(polygonLayers.registered(element)).toBe(true);
    const before = polygonLayers.take(element);
    const topology = polygonLayers.take(element).topologyVersion;
    requiredAt(outer, 0)[0] = 10;
    expect(polygonLayers.take(element).positions?.slice(0, 3)).toEqual(new Float32Array([0, 0, 0]));
    polygonLayers.setColor(element, [1, 0, 0, 1]);
    expect(polygonLayers.take(element).positions).toBe(before.positions);
    expect(polygonLayers.take(element).topologyVersion).toBe(topology);
    const version = polygonLayers.take(element).version;
    polygonLayers.setColor(element, [1, 0, 0, 1]);
    expect(polygonLayers.take(element).version).toBe(version);
  });

  it('becomes inert for invalid polygons and recovers after replacement or clearing', () => {
    const element = layer();
    polygonLayers.setGeometry(element, {
      outer: [
        [0, 0],
        [1, 1]
      ]
    });
    expect(polygonLayers.take(element)).toMatchObject({ ready: false, geometryError: true });
    polygonLayers.setGeometry(element, {
      outer: [
        [0, 0],
        [1, 0],
        [0, 1]
      ]
    });
    expect(polygonLayers.take(element)).toMatchObject({
      ready: true,
      geometryError: false,
      identityInstance: true
    });
    polygonLayers.setGeometry(element, null);
    expect(polygonLayers.take(element).positions).toBeNull();
    expect(polygonLayers.take(element).geometryError).toBe(false);
    expect(() => polygonLayers.take(document.createElement('div')).version).toThrow(TypeError);
  });
});
