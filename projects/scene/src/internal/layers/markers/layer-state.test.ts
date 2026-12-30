// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { readMarker } from '../../../../test/records.js';
import { PointBuffer } from '../points/buffer.js';
import { MarkerBuffer } from './buffer.js';
import { markerLayers } from './layer-state.js';

describe('marker layer state', () => {
  it('keeps shared source captures isolated through empty publications and regrowth', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    markerLayers.register(first, 'cube');
    markerLayers.register(second, 'cube');
    const source = new MarkerBuffer({ capacity: 2 });
    markerLayers.setSource(first, source);
    markerLayers.setSource(second, source);
    expect(markerLayers.take(first)).toMatchObject({ count: 0, ready: true });
    expect(markerLayers.take(second)).toMatchObject({ count: 0, ready: true });

    const record = source.add({ position: [1, 0, 0] });
    markerLayers.publish(first);
    expect(markerLayers.take(first).count).toBe(1);
    expect(markerLayers.take(second).count).toBe(0);
    source.setCount(0);
    markerLayers.publish(first, { count: 0 });
    record.position.x = 2;
    expect(markerLayers.take(first)).toMatchObject({ count: 0, ready: true, uploadRanges: [] });

    source.setCount(1);
    markerLayers.publish(second, { count: 0, start: 1 });
    const regrown = markerLayers.take(second);
    expect(regrown).toMatchObject({ count: 1, ready: true });
    if (!regrown.bytes) throw new Error('Expected a published marker snapshot.');
    expect(readMarker(regrown.bytes, 0).position).toEqual([2, 0, 0]);
    expect(markerLayers.take(first).count).toBe(0);
    expect(() => markerLayers.publish(first, { count: -1 })).toThrow(RangeError);
    expect(markerLayers.take(first)).toMatchObject({ count: 0, ready: true });
  });

  it('validates registration, source kind, and count limits', () => {
    const unregistered = document.createElement('div');
    expect(() => markerLayers.getCount(unregistered)).toThrow(TypeError);

    const layer = document.createElement('nve-scene-cubes');
    markerLayers.register(layer, 'cube');
    expect(() => markerLayers.setSource(layer, new PointBuffer({ capacity: 1 }) as never)).toThrow(TypeError);
    expect(() => markerLayers.setCount(layer, -1)).toThrow(RangeError);

    const instances = markerLayers.take(layer);
    expect(instances.ready).toBe(false);

    const large = new MarkerBuffer({ capacity: 2 });
    large.add();
    large.add();
    markerLayers.setSource(layer, large);
    markerLayers.setCount(layer, 2);
    markerLayers.setCount(layer, 2);
    expect(markerLayers.getCount(layer)).toBe(2);

    markerLayers.setSource(layer, new MarkerBuffer({ records: [{}] }));
    expect(markerLayers.getCount(layer)).toBeUndefined();
  });

  it('handles empty, unchanged, changed, and invalid publications atomically', () => {
    const layer = document.createElement('nve-scene-cubes');
    markerLayers.register(layer, 'cube');
    expect(() => markerLayers.publish(layer)).not.toThrow();

    const source = new MarkerBuffer({ records: [{}] });
    markerLayers.setSource(layer, source);
    expect(() => markerLayers.setCount(layer, 2)).toThrow(RangeError);
    markerLayers.publish(layer);
    expect(markerLayers.take(layer).ready).toBe(true);

    source.mutableBytes.fill(0, 12, 28);
    markerLayers.publish(layer);
    expect(markerLayers.take(layer)).toMatchObject({ count: 0, ready: false });
  });
});
