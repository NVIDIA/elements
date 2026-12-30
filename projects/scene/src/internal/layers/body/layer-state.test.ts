// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';

import { MarkerBuffer } from '../markers/buffer.js';
import { markerLayers } from '../markers/layer-state.js';
import { meshLayers } from '../mesh/layer-state.js';
import { bodyLayers } from './layer-state.js';
import { notifyOwningBodyPart } from './part-notifications.js';

function layer(): HTMLElement {
  const element = document.createElement('nve-scene-body');
  markerLayers.register(element, 'cube');
  bodyLayers.register(element);
  return element;
}
describe('body layer state', () => {
  it('captures compiled alpha independently of tint and replaces it with each compiled generation', () => {
    const body = layer();
    bodyLayers.setGeometry(body, [{ type: 'cube', color: [1, 1, 1, 0.999] }]);
    const translucent = bodyLayers.take(body);
    expect(translucent.transparent).toBe(true);
    bodyLayers.setTint(body, '#ffffff');
    expect(bodyLayers.take(body).transparent).toBe(true);
    expect(() => bodyLayers.setGeometry(body, [{ type: 'cube', scale: [0, 1, 1] }])).toThrow();
    expect(bodyLayers.take(body).transparent).toBe(true);
    bodyLayers.setGeometry(body, [{ type: 'cube' }]);
    expect(bodyLayers.take(body).transparent).toBe(false);
    bodyLayers.setTint(body, '#ffffff80');
    expect(bodyLayers.take(body).transparent).toBe(true);
    bodyLayers.setTint(body, '#ffffff');
    expect(bodyLayers.take(body).transparent).toBe(false);
    bodyLayers.setGeometry(body, [{ type: 'cube', color: [1, 1, 1, 0] }]);
    expect(bodyLayers.take(body).transparent).toBe(true);
    bodyLayers.setGeometry(body, []);
    expect(bodyLayers.take(body)).toMatchObject({ ready: false, transparent: false });
    expect(translucent.transparent).toBe(true);
  });

  it('captures geometry independently of readback and keeps tint edits outside topology updates', () => {
    const body = layer();
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const nodes = [{ geometry: { positions } }];
    bodyLayers.setGeometry(body, nodes);
    expect(bodyLayers.registered(body)).toBe(true);
    expect(bodyLayers.getGeometry(body)).toBe(nodes);
    const before = bodyLayers.take(body);
    const topology = bodyLayers.take(body).topologyVersion;
    positions.fill(9);
    bodyLayers.setTint(body, '#ff0000');
    const after = bodyLayers.take(body);
    expect(after.positions).toBe(before.positions);
    expect(after.positions?.[0]).toBe(0);
    expect(after.color).toEqual([1, 0, 0, 1]);
    expect(after.version).toBeGreaterThan(before.version);
    expect(bodyLayers.take(body).topologyVersion).toBe(topology);
    markerLayers.setSource(body, new MarkerBuffer({ records: [{}] }));
    expect(bodyLayers.take(body).identityInstance).toBe(false);
  });

  it('restores authored geometry after clearing assigned geometry', () => {
    const body = layer();
    const shape = document.createElement('nve-scene-shape');
    body.append(shape);
    bodyLayers.setGeometry(body, null);
    expect(bodyLayers.getGeometry(body)).toHaveLength(1);
    bodyLayers.setGeometry(body, []);
    expect(bodyLayers.take(body).geometryError).toBe(false);
    expect(bodyLayers.getGeometry(body)).toEqual([]);
    bodyLayers.setGeometry(body, null);
    expect(bodyLayers.getGeometry(body)).toHaveLength(1);
  });

  it('observes declarative children only while connected and applies shape changes synchronously', async () => {
    const body = layer();
    markerLayers.connect(body);
    bodyLayers.connect(body);
    const shape = document.createElement('nve-scene-shape');
    body.append(shape);
    await vi.waitFor(() => expect(bodyLayers.getGeometry(body)).toHaveLength(1));
    shape.setAttribute('position', '[2,0,0]');
    notifyOwningBodyPart(shape);
    expect(bodyLayers.getGeometry(body)?.[0]?.position).toEqual([2, 0, 0]);
    bodyLayers.disconnect(body);
    markerLayers.disconnect(body);
    body.replaceChildren();
    await Promise.resolve();
    expect(bodyLayers.getGeometry(body)).toHaveLength(1);
    markerLayers.connect(body);
    bodyLayers.connect(body);
    expect(bodyLayers.getGeometry(body)).toEqual([]);
    bodyLayers.disconnect(body);
    markerLayers.disconnect(body);
  });

  it('compiles registered mesh parts in document order and skips meshes without geometry', () => {
    const body = layer();
    const empty = document.createElement('nve-scene-mesh');
    const mesh = document.createElement('nve-scene-mesh');
    const shape = document.createElement('nve-scene-shape');
    for (const part of [empty, mesh]) {
      markerLayers.register(part, 'cube');
      meshLayers.register(part);
    }
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    meshLayers.replaceGeometry(mesh, { colors: null, indices: null, normals: null, positions, uvs: null });
    mesh.setAttribute('position', '[0,0,2]');
    mesh.setAttribute('color', '#ff0000');
    body.append(empty, shape, mesh);
    notifyOwningBodyPart(mesh);
    const geometry = bodyLayers.getGeometry(body);
    expect(geometry).toHaveLength(2);
    expect(geometry?.[0]?.type).toBe('cube');
    expect(geometry?.[1]).toMatchObject({ color: [1, 0, 0, 1], position: [0, 0, 2] });
    expect(geometry?.[1]?.geometry?.positions).toEqual(positions);
    expect(bodyLayers.take(body).geometryError).toBe(false);
  });

  it('keeps accepted geometry after invalid input and rejects access to unregistered elements', () => {
    const body = layer();
    bodyLayers.setGeometry(body, [{ type: 'cube' }]);
    const before = bodyLayers.take(body);
    expect(() => bodyLayers.setGeometry(body, [{ type: 'cube', scale: [0, 1, 1] }])).toThrow();
    expect(bodyLayers.take(body).positions).toBe(before.positions);
    expect(() => bodyLayers.getGeometry(document.createElement('div'))).toThrow(TypeError);
  });
});
