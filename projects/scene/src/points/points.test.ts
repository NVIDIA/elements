// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { POINT } from '@nvidia-elements/scene';
import { PointBuffer } from '@nvidia-elements/scene/points';
import { getStreamingLayerRenderData, takeStreamingLayerRenderData } from '../internal/layers/streaming/layer-state.js';
import { ScenePoints } from './points.js';
import './define.js';

describe(ScenePoints.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
  });

  it('exposes the point streaming contract', async () => {
    fixture = await createFixture(html`<nve-scene-points size="5"></nve-scene-points>`);
    const layer = required(fixture.querySelector<ScenePoints>(ScenePoints.metadata.tag), 'Expected points fixture.');
    await elementIsStable(layer);
    const points = new PointBuffer({ capacity: 2 });
    points.add({ position: [0, 0, 0] });
    points.add({ position: [1, 2, 3] });
    expect(ScenePoints.layout).toBe(POINT);
    expect(layer?.size).toBe(5);
    expect(layer?.sizeUnit).toBe('pixel');
    if (!layer) throw new Error('Expected point layer.');
    expect(layer.interactive).toBe(false);
    layer.interactive = true;
    await elementIsStable(layer);
    expect(layer.interactive).toBe(true);
    expect(layer.hasAttribute('interactive')).toBe(false);
    layer.interactive = true;
    expect(layer.interactive).toBe(true);
    layer.source = points;
    layer.countLimit = 1;
    expect(layer.source).toBe(points);
    expect(layer.countLimit).toBe(1);
    expect(() => layer.publish()).not.toThrow();
    layer.source = null;
    expect(layer.source).toBeNull();
    expect(() => layer.publish()).not.toThrow();
    layer.source = points;
    layer.countLimit = 1;
    expect(() => (layer.countLimit = 3)).toThrow(RangeError);
    expect(layer.countLimit).toBe(1);
  });

  it('retains separate planar generations across input reuse, packed edits and source replacement', () => {
    const first = document.createElement('nve-scene-points');
    const second = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    first.source = source;
    second.source = source;
    const xyz = new Float32Array([0, 1, 2, 3, 4, 5, 6]).subarray(1);
    const rgba = new Uint8Array([0, 1, 2, 3, 255, 4, 5, 6, 255]).subarray(1);
    first.publishPlanar(xyz, rgba);
    const accepted = takeStreamingLayerRenderData(first);
    expect(accepted).toMatchObject({ planar: true, count: 2, opaque: true, transparent: false });
    expect(accepted.bytes?.slice(24)).toEqual(rgba);
    second.publishPlanar(xyz.fill(9), rgba.fill(0));
    xyz.fill(0);
    rgba.fill(255);
    expect(takeStreamingLayerRenderData(second)).toMatchObject({ planar: true, transparent: true, opaque: false });
    second.source = null;
    expect(source.at(1).position.toArray()).toEqual([9, 9, 9]);
    source.at(0).position.x = 7;
    expect(getStreamingLayerRenderData(first).bytes?.slice(24)).toEqual(new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]));
    first.publish({ start: 1, count: 1 });
    const updated = takeStreamingLayerRenderData(first);
    expect(updated).toMatchObject({ planar: false, opaque: true, transparent: true });
    expect(new DataView(updated.bytes!.buffer).getFloat32(0, true)).toBe(1);
    expect(new DataView(updated.bytes!.buffer).getFloat32(16, true)).toBe(9);
  });

  it('keeps a packed view current and isolates unpublished edits across count changes', () => {
    const layer = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    layer.source = source;
    const xyz = new Float32Array(6).fill(2);
    const rgba = new Uint8Array(8).fill(255);
    layer.publishPlanar(xyz, rgba);
    const bytes = new DataView(source.mutableBytes.buffer);
    expect(bytes.getFloat32(16, true)).toBe(2);
    layer.publishPlanar(xyz.fill(3), rgba);
    expect(bytes.getFloat32(16, true)).toBe(3);
    bytes.setFloat32(0, 8, true);
    bytes.setFloat32(16, 9, true);
    source.setCount(1);
    layer.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(layer).count).toBe(1);
    source.setCount(2);
    layer.publish({ count: 0 });
    const data = takeStreamingLayerRenderData(layer);
    expect(data.count).toBe(2);
    const published = new DataView(data.bytes!.buffer);
    expect(published.getFloat32(0, true)).toBe(3);
    expect(published.getFloat32(16, true)).toBe(9);
  });

  it('publishes a deferred generation to another layer only on request', () => {
    const first = document.createElement('nve-scene-points');
    const second = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    first.source = source;
    second.source = source;
    first.publishPlanar(new Float32Array(6).fill(7), new Uint8Array(8));
    expect(getStreamingLayerRenderData(second).opaque).toBe(true);
    second.publish();
    const data = takeStreamingLayerRenderData(second);
    expect(data).toMatchObject({ opaque: false, transparent: true });
    expect(new DataView(data.bytes!.buffer).getFloat32(16, true)).toBe(7);
    source.setCount(1);
    first.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(first)).toMatchObject({ count: 1, planar: true });
    source.setCount(2);
    first.publish({ count: 0 });
    const restored = takeStreamingLayerRenderData(first);
    expect(restored).toMatchObject({ count: 2, transparent: true });
    expect(new DataView(restored.bytes!.buffer).getFloat32(16, true)).toBe(7);
  });

  it('queries the published position plane and respects the draw limit', () => {
    const scene = document.createElement('nve-scene');
    const layer = document.createElement('nve-scene-points');
    scene.append(layer);
    layer.source = new PointBuffer({ capacity: 3 }).setCount(3);
    const xyz = new Float32Array([1, 2, 3, 4, -5, 6, 7, 8, 9]);
    layer.publishPlanar(xyz, new Uint8Array(12).fill(255));
    xyz.fill(0);
    layer.countLimit = 2;
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [1, -5, 3], maximum: [4, 2, 6] });
    layer.countLimit = undefined;
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [1, -5, 3], maximum: [7, 8, 9] });
    expect(takeStreamingLayerRenderData(layer).uploadRanges).toEqual([{ offset: 0, size: 48 }]);
  });

  it('keeps earlier handles and byte views live without exposing accepted records', () => {
    const layer = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    const handle = source.at(1);
    layer.source = source;
    const xyz = new Float32Array(6);
    const rgba = new Uint8Array(8).fill(255);
    layer.publishPlanar(xyz.fill(7), rgba);
    expect(handle.position.z).toBe(7);
    const bytes = source.mutableBytes;
    layer.publishPlanar(xyz.fill(8), rgba);
    expect(new DataView(bytes.buffer).getFloat32(16, true)).toBe(8);
    bytes.fill(0);
    expect(new DataView(takeStreamingLayerRenderData(layer).bytes!.buffer).getFloat32(16, true)).toBe(8);
  });

  it('reads the last full cloud through packed APIs after a switch to a different source', () => {
    const layer = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    layer.source = source;
    const xyz = new Float32Array(6);
    const rgba = new Uint8Array(8).fill(255);
    layer.publishPlanar(xyz.fill(1), rgba);
    const storage = takeStreamingLayerRenderData(layer).bytes;
    layer.publishPlanar(xyz.fill(2), rgba);
    expect(takeStreamingLayerRenderData(layer).bytes).toBe(storage);
    layer.source = new PointBuffer({ capacity: 2 }).setCount(2);
    layer.publishPlanar(xyz.fill(3), rgba);
    source.set(1, { position: [4, 5, 6] });
    expect(source.at(0).position.toArray()).toEqual([2, 2, 2]);
    expect(source.at(1).position.toArray()).toEqual([4, 5, 6]);
  });

  it('captures planar subviews independently and supports later packed edits and prefix changes', () => {
    const layer = document.createElement('nve-scene-points');
    const other = document.createElement('nve-scene-points');
    const points = new PointBuffer({ capacity: 2 }).setCount(2);
    layer.source = points;
    other.source = points;
    const xyz = new Float32Array([0, 1, 2, 3, -4, 5, 6]).subarray(1);
    const rgba = new Uint8Array([0, 10, 20, 30, 255, 40, 50, 60, 128]).subarray(1);
    layer.publishPlanar(xyz, rgba);
    xyz.fill(0);
    rgba.fill(0);
    const data = takeStreamingLayerRenderData(layer);
    expect(data).toMatchObject({ count: 2, opaque: true, transparent: true, ready: true });
    expect(points.at(1).position.toArray()).toEqual([-4, 5, 6]);
    expect(data.bytes?.slice(12, 16)).toEqual(new Uint8Array([10, 20, 30, 255]));
    expect(data.bytes).toEqual(points.mutableBytes);
    expect(getStreamingLayerRenderData(other)).toMatchObject({ opaque: true, transparent: false });
    other.publish();
    points.at(0).position.x = 9;
    points.at(1).color = 'red';
    layer.publish({ start: 1, count: 1 });
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({
      transparent: false,
      uploadRanges: [{ offset: POINT.stride, size: POINT.stride }]
    });
    expect(new DataView(data.bytes!.buffer).getFloat32(0, true)).toBe(1);
    expect(getStreamingLayerRenderData(other).transparent).toBe(true);
    points.setCount(1);
    layer.publishPlanar(xyz.subarray(0, 3), rgba.subarray(0, 4));
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 1, opaque: false, transparent: true });
    points.setCount(2);
    layer.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 2, opaque: true, transparent: true });
  });

  it('recovers the entire previous snapshot after a late invalid planar coordinate', () => {
    const layer = document.createElement('nve-scene-points');
    layer.source = new PointBuffer({ capacity: 2 }).setCount(2);
    const xyz = new Float32Array(6).fill(3.4e38);
    const rgba = new Uint8Array(8).fill(255);
    layer.publishPlanar(xyz, rgba);
    const accepted = takeStreamingLayerRenderData(layer).bytes?.slice();
    expect(accepted).toBeDefined();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const value of [NaN, Infinity, -Infinity]) {
        xyz[0] = 42;
        xyz[5] = value;
        layer.publishPlanar(xyz, rgba.fill(0));
        expect(takeStreamingLayerRenderData(layer)).toMatchObject({ ready: false, uploadRanges: [] });
        layer.publish({ count: 0 });
        const recovered = takeStreamingLayerRenderData(layer);
        expect(recovered).toMatchObject({ ready: true, opaque: true, transparent: false });
        expect(recovered.uploadRanges).toEqual([]);
        expect(recovered.bytes).toEqual(accepted);
      }
      layer.publishPlanar(xyz.fill(1), rgba);
      expect(takeStreamingLayerRenderData(layer)).toMatchObject({ planar: true, ready: true, transparent: true });
    } finally {
      error.mockRestore();
    }
  });

  it('preserves an upload queued before a rejected publication', () => {
    const layer = document.createElement('nve-scene-points');
    const points = new PointBuffer({ capacity: 1 }).setCount(1);
    layer.source = points;
    takeStreamingLayerRenderData(layer);
    layer.publishPlanar(new Float32Array([1, 2, 3]), new Uint8Array(4));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      points.mutableBytes.fill(255);
      layer.publish();
      expect(takeStreamingLayerRenderData(layer)).toMatchObject({ ready: false, uploadRanges: [] });
      layer.publish({ count: 0 });
      expect(takeStreamingLayerRenderData(layer)).toMatchObject({
        ready: true,
        transparent: true,
        uploadRanges: [{ offset: 0, size: POINT.stride }]
      });
    } finally {
      error.mockRestore();
    }
  });

  it('checks planar input before writing and accepts an empty cloud', () => {
    const layer = document.createElement('nve-scene-points');
    const xyz = new Float32Array(3);
    const rgba = new Uint8Array(4);
    expect(() => layer.publishPlanar(xyz, rgba)).toThrow(TypeError);
    const points = new PointBuffer({ capacity: 1 }).setCount(1);
    layer.source = points;
    takeStreamingLayerRenderData(layer);
    expect(() => layer.publishPlanar(xyz.subarray(1), rgba)).toThrow(RangeError);
    expect(() => layer.publishPlanar(xyz, rgba.subarray(1))).toThrow(RangeError);
    expect(() => layer.publishPlanar(xyz, points.mutableBytes.subarray(0, 4))).toThrow(TypeError);
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 1, ready: true, uploadRanges: [] });
    points.setCount(0);
    layer.publishPlanar(new Float32Array(), new Uint8Array());
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 0, ready: true, uploadRanges: [] });
  });

  it('renders the point source independently of light DOM children', async () => {
    fixture = await createFixture(html`<nve-scene-points></nve-scene-points>`);
    const layer = required(fixture.querySelector<ScenePoints>(ScenePoints.metadata.tag), 'Expected points fixture.');
    const points = new PointBuffer({ capacity: 1 });
    points.add({ position: [0, 0, 0] });
    layer.source = points;
    const child = document.createElement('span');
    layer.append(child);
    await elementIsStable(layer);
    expect(child.assignedSlot).toBeNull();
    expect(getStreamingLayerRenderData(layer)).toMatchObject({ count: 1, ready: true });
  });

  it('restores the default size for invalid values', async () => {
    fixture = await createFixture(html`<nve-scene-points size="0"></nve-scene-points>`);
    const layer = required(fixture.querySelector<ScenePoints>(ScenePoints.metadata.tag), 'Expected points fixture.');
    await elementIsStable(layer);
    expect(layer?.size).toBe(3);
    if (!layer) throw new Error('Expected point layer.');
    layer.setAttribute('size', 'NaN');
    await elementIsStable(layer);
    expect(layer.size).toBe(3);
    layer.setAttribute('size', '-1');
    await elementIsStable(layer);
    expect(layer.size).toBe(3);
    layer.removeAttribute('size');
    await elementIsStable(layer);
    expect(layer.size).toBe(3);
  });

  it('supports world-sized points and normalizes invalid size units', async () => {
    fixture = await createFixture(html`<nve-scene-points size-unit="world"></nve-scene-points>`);
    const layer = required(fixture.querySelector<ScenePoints>(ScenePoints.metadata.tag), 'Expected points fixture.');
    await elementIsStable(layer);
    expect(layer?.sizeUnit).toBe('world');
    if (!layer) throw new Error('Expected point layer.');

    layer.sizeUnit = 'pixel';
    await elementIsStable(layer);
    expect(layer.sizeUnit).toBe('pixel');
    layer.setAttribute('size-unit', 'unknown');
    await elementIsStable(layer);
    expect(layer.sizeUnit).toBe('pixel');
    layer.removeAttribute('size-unit');
    await elementIsStable(layer);
    expect(layer.sizeUnit).toBe('pixel');
  });
});
