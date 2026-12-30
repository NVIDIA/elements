// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { heightfieldLayers } from './layer-state.js';

const grid = () => ({
  columns: 2,
  heights: new Float32Array([0, 1, 2, 3]),
  rows: 2,
  spacing: 1
});

describe('heightfield layer state', () => {
  it('reuses the sampler for one captured grid and replaces or clears it with that grid', () => {
    const layer = document.createElement('div');
    heightfieldLayers.register(layer, [1, 1, 1, 1]);
    expect(heightfieldLayers.getSampler(layer)).toBeNull();
    const source = { ...grid(), origin: [10, -5] as const };
    heightfieldLayers.setGrid(layer, source);
    const first = heightfieldLayers.getSampler(layer);
    expect(first?.heightAt(10, -5)).toBe(0);
    source.heights[0] = 7;
    heightfieldLayers.setColor(layer, [0.5, 0.5, 0.5, 1]);
    expect(heightfieldLayers.getSampler(layer)).toBe(first);
    expect(first?.heightAt(10, -5)).toBe(0);
    heightfieldLayers.setGrid(layer, source);
    expect(heightfieldLayers.getSampler(layer)).not.toBe(first);
    expect(heightfieldLayers.getSampler(layer)?.heightAt(10, -5)).toBe(7);
    expect(first?.heightAt(10, -5)).toBe(0);
    heightfieldLayers.setGrid(layer, { ...source, spacing: 0 });
    expect(heightfieldLayers.getSampler(layer)).toBeNull();
    heightfieldLayers.setGrid(layer, source);
    expect(heightfieldLayers.getSampler(layer)?.heightAt(10, -5)).toBe(7);
    heightfieldLayers.setGrid(layer, null);
    expect(heightfieldLayers.getSampler(layer)).toBeNull();
  });

  it('captures byte alpha with each grid generation and clears it after invalid or absent grids', () => {
    const layer = document.createElement('div');
    heightfieldLayers.register(layer, [1, 1, 1, 1]);
    const colors = new Uint8Array(16).fill(255);
    const source = { ...grid(), colors };
    heightfieldLayers.setGrid(layer, source);
    const opaque = heightfieldLayers.take(layer);
    colors[3] = 254;
    expect(heightfieldLayers.take(layer).transparent).toBe(false);
    heightfieldLayers.setColor(layer, [1, 1, 1, 0.5]);
    expect(heightfieldLayers.take(layer).transparent).toBe(true);
    heightfieldLayers.setColor(layer, [1, 1, 1, 1]);
    expect(heightfieldLayers.take(layer).transparent).toBe(false);
    heightfieldLayers.setGrid(layer, source);
    expect(heightfieldLayers.take(layer).transparent).toBe(true);
    colors[3] = 0;
    heightfieldLayers.setGrid(layer, source);
    expect(heightfieldLayers.take(layer).transparent).toBe(true);
    expect(opaque.heightfield?.colors?.[3]).toBe(255);
    expect(opaque.transparent).toBe(false);
    heightfieldLayers.setGrid(layer, { ...source, spacing: 0 });
    expect(heightfieldLayers.take(layer)).toMatchObject({ ready: false, transparent: false });
    colors.fill(255);
    heightfieldLayers.setGrid(layer, source);
    expect(heightfieldLayers.take(layer)).toMatchObject({ ready: true, transparent: false });
    colors[3] = 128;
    heightfieldLayers.setGrid(layer, source);
    heightfieldLayers.setGrid(layer, grid());
    expect(heightfieldLayers.take(layer).transparent).toBe(false);
    heightfieldLayers.setGrid(layer, source);
    heightfieldLayers.setGrid(layer, null);
    expect(heightfieldLayers.take(layer).transparent).toBe(false);
  });

  it('snapshots grids, retains topology for stable updates, and tracks color', () => {
    const layer = document.createElement('div');
    heightfieldLayers.register(layer, [0.5, 0.5, 0.5, 1]);
    heightfieldLayers.setColor(layer, [0.5, 0.5, 0.5, 1]);
    const first = grid();
    heightfieldLayers.setGrid(layer, first);
    const topologyVersion = heightfieldLayers.take(layer).topologyVersion;
    const version = heightfieldLayers.take(layer).version;
    first.heights[0] = 99;
    expect(heightfieldLayers.take(layer).heightfield?.heights[0]).toBe(0);
    heightfieldLayers.setGrid(layer, first);
    expect(heightfieldLayers.take(layer).heightfield?.heights[0]).toBe(99);
    expect(heightfieldLayers.take(layer).topologyVersion).toBe(topologyVersion);
    expect(heightfieldLayers.take(layer).version).toBeGreaterThan(version);
    expect(heightfieldLayers.take(layer)).toMatchObject({ identityInstance: true, ready: true });
    heightfieldLayers.setColor(layer, [1, 1, 1, 0.5]);
    expect(heightfieldLayers.take(layer).transparent).toBe(true);
  });

  it('rejects unregistered layers and non-object grid values', () => {
    const layer = document.createElement('div');
    expect(() => heightfieldLayers.take(layer).heightfield).toThrow(TypeError);

    const registered = document.createElement('div');
    heightfieldLayers.register(registered, [0.5, 0.5, 0.5, 1]);
    heightfieldLayers.setGrid(registered, 5);
    expect(heightfieldLayers.take(registered).geometryError).toBe(true);
    heightfieldLayers.setGrid(registered, null);
    expect(heightfieldLayers.take(registered).geometryError).toBe(false);
  });

  it('reports invalid grid and child episodes and becomes inert', async () => {
    const layer = document.createElement('div');
    heightfieldLayers.register(layer, [0.5, 0.5, 0.5, 1]);
    const events: string[] = [];
    layer.addEventListener('nve-scene-error', event => events.push(event.detail.code));
    heightfieldLayers.setGrid(layer, { ...grid(), spacing: 0 });
    expect(heightfieldLayers.take(layer).geometryError).toBe(true);
    expect(events).toContain('heightfield-grid');
    heightfieldLayers.setGrid(layer, grid());
    heightfieldLayers.connect(layer);
    layer.append(document.createElement('span'));
    await new Promise<void>(resolve => queueMicrotask(resolve));
    expect(heightfieldLayers.take(layer).geometryError).toBe(true);
    expect(events).toContain('layer-child');
  });
});
