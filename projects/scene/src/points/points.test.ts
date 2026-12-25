// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { POINT } from '@nvidia-elements/scene';
import { PointBuffer } from '@nvidia-elements/scene/points';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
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
    expect(layer.size).toBe(5);
    expect(layer.sizeUnit).toBe('pixel');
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

  it('reads point appearance attributes and restores defaults when removed', () => {
    const layer = document.createElement('nve-scene-points');
    layer.setAttribute('shape', 'circle');
    layer.setAttribute('softness', '0.5');
    layer.setAttribute('min-size', '2');
    layer.setAttribute('max-size', '32');
    expect(layer).toMatchObject({ shape: 'circle', softness: 0.5, minSize: 2, maxSize: 32 });
    for (const name of ['shape', 'softness', 'min-size', 'max-size']) layer.removeAttribute(name);
    expect(layer).toMatchObject({ shape: 'square', softness: 0, minSize: 0, maxSize: 0, sizes: null });
  });

  it('copies optional point sizes and preserves the previous sizes after invalid assignments', () => {
    const layer = document.createElement('nve-scene-points');
    const sizes = new Float32Array([2, 3]);
    layer.sizes = sizes;
    sizes.fill(42);
    layer.sizes.fill(9);
    for (const value of [0, -1, NaN, Infinity]) {
      expect(() => (layer.sizes = new Float32Array([2, value]))).toThrow(RangeError);
    }
    // @ts-expect-error Only a Float32Array can supply per-point sizes.
    expect(() => (layer.sizes = [4])).toThrow(TypeError);
    expect(layer.sizes).toEqual(new Float32Array([2, 3]));
    layer.sizes = null;
    expect(layer.sizes).toBeNull();
    expect(POINT.stride).toBe(16);
  });

  it('includes only active world diameters in bounds and invalidates cached sizes', () => {
    const scene = document.createElement('nve-scene');
    const layer = document.createElement('nve-scene-points');
    scene.append(layer);
    layer.source = new PointBuffer({ records: [{}, { position: [10, 0, 0] }] });
    layer.sizeUnit = 'world';
    layer.shape = 'circle';
    layer.size = 2;
    layer.sizes = new Float32Array([4, 6]);
    const bounds = () => scene.getBounds({ content: [layer] });
    expect(bounds()).toEqual({ minimum: [-2, -3, -3], maximum: [13, 3, 3] });
    layer.sizes = new Float32Array([6]);
    expect(bounds()).toEqual({ minimum: [-3, -3, -3], maximum: [11, 3, 3] });
    layer.countLimit = 1;
    expect(bounds()?.maximum).toEqual([3, 3, 3]);
    layer.sizes = null;
    expect(bounds()?.maximum).toEqual([1, 1, 1]);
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
    expect(new DataView(required(updated.bytes, 'Expected bytes.').buffer).getFloat32(0, true)).toBe(1);
    expect(new DataView(required(updated.bytes, 'Expected bytes.').buffer).getFloat32(16, true)).toBe(9);
  });

  it('rejects marker batch options without capturing pending point edits', () => {
    const layer = document.createElement('nve-scene-points');
    const source = new PointBuffer({ records: [{}] });
    layer.source = source;
    const initial = takeStreamingLayerRenderData(layer);
    const initialBytes = initial.bytes?.slice();
    source.at(0).position.x = 2;

    expect(() => {
      Reflect.apply(layer.publish.bind(layer), layer, [{ ranges: [{ start: 0, count: 1 }] }]);
    }).toThrow(TypeError);
    const retained = takeStreamingLayerRenderData(layer);
    expect(retained).toMatchObject({ count: 1, uploadRanges: [], version: initial.version });
    expect(retained.bytes).toEqual(initialBytes);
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
    const published = new DataView(required(data.bytes, 'Expected bytes.').buffer);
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
    expect(new DataView(required(data.bytes, 'Expected bytes.').buffer).getFloat32(16, true)).toBe(7);
    source.setCount(1);
    first.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(first)).toMatchObject({ count: 1, planar: true });
    source.setCount(2);
    first.publish({ count: 0 });
    const restored = takeStreamingLayerRenderData(first);
    expect(restored).toMatchObject({ count: 2, transparent: true });
    expect(new DataView(required(restored.bytes, 'Expected bytes.').buffer).getFloat32(16, true)).toBe(7);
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

  it('keeps variable active prefixes planar and retains inactive records across replacements', () => {
    const scene = document.createElement('nve-scene');
    const layer = document.createElement('nve-scene-points');
    const points = new PointBuffer({ capacity: 4 }).setCount(4);
    scene.append(layer);
    layer.source = points;
    const xyz = new Float32Array([1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0]);
    const rgba = new Uint8Array([10, 0, 0, 255, 20, 0, 0, 255, 30, 0, 0, 255, 40, 0, 0, 255]);
    layer.publishPlanar(xyz, rgba);
    const storage = takeStreamingLayerRenderData(layer).bytes;

    points.setCount(3);
    xyz[6] = 7;
    rgba[8] = 70;
    layer.publishPlanar(xyz.subarray(0, 9), rgba.subarray(0, 12));
    const partial = takeStreamingLayerRenderData(layer);
    expect(partial).toMatchObject({
      capacity: 4,
      count: 3,
      planar: true,
      uploadRanges: [
        { offset: 0, size: 36 },
        { offset: 48, size: 12 }
      ]
    });
    expect(partial.bytes).toBe(storage);
    expect(partial.bytes?.slice(48, 60)).toEqual(rgba.subarray(0, 12));
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [1, 0, 0], maximum: [7, 0, 0] });
    layer.countLimit = 2;
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [1, 0, 0], maximum: [2, 0, 0] });
    layer.countLimit = undefined;

    points.setCount(1);
    layer.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 1, planar: true, uploadRanges: [] });
    xyz[0] = 6;
    rgba[0] = 60;
    layer.publishPlanar(xyz.subarray(0, 3), rgba.subarray(0, 4));
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 1, planar: true });
    points.setCount(0);
    layer.publishPlanar(new Float32Array(), new Uint8Array());
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 0, ready: true, uploadRanges: [] });

    points.setCount(4);
    layer.publish({ count: 0 });
    const bytes = points.mutableBytes;
    const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect([0, 16, 32, 48].map(offset => records.getFloat32(offset, true))).toEqual([6, 2, 7, 4]);
    expect([12, 28, 44, 60].map(offset => records.getUint8(offset))).toEqual([60, 20, 70, 40]);
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [2, 0, 0], maximum: [7, 0, 0] });

    records.setFloat32(0, -9, true);
    points.at(2).position.x = -5;
    layer.publish({ start: 2, count: 1 });
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 4, planar: false });
    expect(scene.getBounds({ content: [layer] })).toEqual({ minimum: [-5, 0, 0], maximum: [6, 0, 0] });
  });

  it('keeps earlier handles and byte views live without exposing accepted records', () => {
    const layer = document.createElement('nve-scene-points');
    const source = new PointBuffer({ capacity: 2 }).setCount(2);
    const handle = source.at(0);
    layer.source = source;
    const xyz = new Float32Array(6);
    const rgba = new Uint8Array(8).fill(255);
    layer.publishPlanar(xyz.fill(7), rgba);
    expect(handle.position.z).toBe(7);
    const bytes = source.mutableBytes;
    source.setCount(1);
    layer.publishPlanar(xyz.fill(8).subarray(0, 3), rgba.subarray(0, 4));
    expect(handle.position.z).toBe(8);
    const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(records.getFloat32(0, true)).toBe(8);
    expect(records.getFloat32(16, true)).toBe(7);
    bytes.fill(0);
    const accepted = required(takeStreamingLayerRenderData(layer).bytes, 'Expected accepted point records.');
    expect(new DataView(accepted.buffer, accepted.byteOffset, accepted.byteLength).getFloat32(0, true)).toBe(8);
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
    expect(new DataView(required(data.bytes, 'Expected bytes.').buffer).getFloat32(0, true)).toBe(1);
    expect(getStreamingLayerRenderData(other).transparent).toBe(true);
    points.setCount(1);
    layer.publishPlanar(xyz.subarray(0, 3), rgba.subarray(0, 4));
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 1, opaque: false, transparent: true });
    points.setCount(2);
    layer.publish({ count: 0 });
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count: 2, opaque: true, transparent: true });
  });

  it('honors cropped planar input when a translucent point becomes opaque', () => {
    const layer = document.createElement('nve-scene-points');
    layer.source = new PointBuffer({ capacity: 3 }).setCount(3);
    const xyz = new Float32Array(11).fill(NaN).subarray(1, -1).fill(1);
    const rgba = new Uint8Array(14).fill(255).subarray(1, -1).fill(180);
    rgba[3] = 0;
    rgba[11] = 254;
    layer.publishPlanar(xyz, rgba);
    const translucent = takeStreamingLayerRenderData(layer);
    expect(translucent).toMatchObject({ count: 3, planar: true, ready: true, opaque: false, transparent: true });
    expect(translucent.bytes?.subarray(xyz.byteLength)).toEqual(rgba);

    rgba[11] = 255;
    layer.publishPlanar(xyz, rgba);
    const mixed = takeStreamingLayerRenderData(layer);
    expect(mixed).toMatchObject({ count: 3, planar: false, ready: true, opaque: true, transparent: true });
    expect(mixed.bytes?.[3 * POINT.stride - 1]).toBe(255);
  });

  it('preserves both opacity passes when a middle point becomes translucent', () => {
    const layer = document.createElement('nve-scene-points');
    layer.source = new PointBuffer({ capacity: 3 }).setCount(3);
    const xyz = new Float32Array(9);
    const rgba = new Uint8Array(12).fill(255);
    layer.publishPlanar(xyz, rgba);
    expect(takeStreamingLayerRenderData(layer)).toMatchObject({ planar: true, opaque: true, transparent: false });

    rgba[7] = 254;
    layer.publishPlanar(xyz, rgba);
    const mixed = takeStreamingLayerRenderData(layer);
    expect(mixed).toMatchObject({ planar: false, ready: true, opaque: true, transparent: true });
    expect(mixed.bytes?.[2 * POINT.stride - 1]).toBe(254);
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

  describe('preparePlanar', () => {
    let layer: ScenePoints;
    let source: PointBuffer;
    let xyz: Float32Array;
    let rgba: Uint8Array;

    beforeEach(() => {
      layer = document.createElement('nve-scene-points');
      source = new PointBuffer({ capacity: 2 }).setCount(2);
      layer.source = source;
      xyz = new Float32Array([NaN, 1, 2, 3, 4, 5, 6, NaN]).subarray(1, -1);
      rgba = new Uint8Array([0, 10, 20, 30, 254, 40, 50, 60, 128, 0]).subarray(1, -1);
      takeStreamingLayerRenderData(layer);
    });

    it('keeps preparation isolated and publishes a snapshot that survives input reuse', () => {
      const other = document.createElement('nve-scene-points');
      const before = getStreamingLayerRenderData(layer);
      const previousBytes = before.bytes?.slice();
      const version = source.version;
      const prepared = required(layer.preparePlanar(xyz, rgba), 'Expected prepared cloud.');
      other.source = source;
      const previousOther = takeStreamingLayerRenderData(other).bytes?.slice();
      expect(previousOther).toEqual(previousBytes);
      const expectedColors = rgba.slice();
      xyz.fill(NaN);
      rgba.fill(255);

      expect(source.version).toBe(version);
      expect(takeStreamingLayerRenderData(layer)).toMatchObject({
        bytes: previousBytes,
        uploadRanges: [],
        version: before.version
      });
      expect(prepared.publish()).toBe(true);
      expect(prepared.publish()).toBe(false);
      const published = takeStreamingLayerRenderData(layer);
      expect(published).toMatchObject({
        count: 2,
        opaque: false,
        planar: true,
        ready: true,
        transparent: true,
        uploadRanges: [{ offset: 0, size: 2 * POINT.stride }]
      });
      expect(published.bytes?.subarray(24)).toEqual(expectedColors);
      expect(source.at(1).position.toArray()).toEqual([4, 5, 6]);
      expect(getStreamingLayerRenderData(other).bytes).toEqual(previousOther);
      expect(getStreamingLayerRenderData(other).uploadRanges).toEqual([]);
    });

    it('reuses at most two snapshot buffers without changing the active one during preparation', () => {
      const storage = new Set<ArrayBufferLike>();
      for (let index = 1; index <= 6; index++) {
        const active = getStreamingLayerRenderData(layer);
        const previous = active.bytes?.slice();
        const prepared = required(layer.preparePlanar(xyz.fill(index), rgba), 'Expected prepared cloud.');
        expect(takeStreamingLayerRenderData(layer)).toMatchObject({ bytes: previous, uploadRanges: [] });
        expect(prepared.publish()).toBe(true);
        const { bytes } = takeStreamingLayerRenderData(layer);
        storage.add(required(bytes, 'Expected published storage.').buffer);
      }
      expect(storage.size).toBe(2);
      expect(source.at(1).position.toArray()).toEqual([6, 6, 6]);
      source.at(0).position.x = 12;
      layer.publish({ start: 0, count: 1 });
      const bytes = required(takeStreamingLayerRenderData(layer).bytes, 'Expected packed publication.');
      const packed = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      expect(packed.getFloat32(0, true)).toBe(12);
      expect(packed.getFloat32(POINT.stride, true)).toBe(6);
    });

    it('keeps only the latest preparation and drops canceled or unsupported seeks', () => {
      const superseded = required(layer.preparePlanar(xyz, rgba), 'Expected initial cloud.');
      const current = required(layer.preparePlanar(xyz.fill(7), rgba), 'Expected next cloud.');
      superseded.cancel();
      expect(superseded.publish()).toBe(false);
      expect(current.publish()).toBe(true);
      const canceled = required(layer.preparePlanar(xyz.fill(9), rgba), 'Expected canceled seek.');
      canceled.cancel();
      canceled.cancel();
      expect(canceled.publish()).toBe(false);

      const unsupported = required(layer.preparePlanar(xyz, rgba), 'Expected cloud before a mixed seek.');
      rgba[3] = 255;
      expect(layer.preparePlanar(xyz, rgba)).toBeUndefined();
      expect(unsupported.publish()).toBe(false);
      const latest = required(layer.preparePlanar(xyz.fill(8), rgba.fill(255)), 'Expected latest seek.');
      expect(latest.publish()).toBe(true);
      expect(source.at(0).position.x).toBe(8);
    });

    it('validates arguments and retains the pending snapshot when a malformed attempt throws', () => {
      layer.source = null;
      expect(() => layer.preparePlanar(xyz, rgba)).toThrow(TypeError);
      layer.source = source;
      const prepared = required(layer.preparePlanar(xyz, rgba), 'Expected a valid cloud.');
      // @ts-expect-error Runtime callers may supply the wrong view.
      expect(() => layer.preparePlanar(rgba, rgba)).toThrow(TypeError);
      expect(() => layer.preparePlanar(xyz.subarray(1), rgba)).toThrow(RangeError);
      expect(() => layer.preparePlanar(xyz, rgba.subarray(1))).toThrow(RangeError);
      expect(prepared.publish()).toBe(true);
      const alias = source.mutableBytes.subarray(0, rgba.length);
      expect(() => layer.preparePlanar(xyz, alias)).toThrow(TypeError);
      expect(layer.preparePlanar(xyz, rgba)).toBeUndefined();
    });

    it('rejects nonfinite coordinates, empty clouds, and escaped handles', () => {
      xyz[5] = Infinity;
      expect(layer.preparePlanar(xyz, rgba)).toBeUndefined();
      source.setCount(0);
      expect(layer.preparePlanar(new Float32Array(), new Uint8Array())).toBeUndefined();
      source.setCount(2);
      source.at(0);
      expect(layer.preparePlanar(xyz.fill(1), rgba)).toBeUndefined();
    });

    it('checks every coordinate and opacity in odd and even active prefixes', () => {
      const points = new PointBuffer({ capacity: 11 });
      layer.source = points;
      for (const count of [1, 2, 3, 4, 5, 6, 8, 11]) {
        points.setCount(count);
        const positions = new Float32Array(count * 3 + 1).subarray(1).fill(3.4e38);
        const colors = new Uint8Array(count * 4 + 1).subarray(1).fill(255);
        expect(layer.preparePlanar(positions, colors)?.publish()).toBe(true);
        for (let offset = 0; offset < positions.length; offset++) {
          positions[offset] = offset % 2 ? NaN : Infinity;
          expect(layer.preparePlanar(positions, colors)).toBeUndefined();
          positions[offset] = 1;
        }
        for (let offset = 3; count > 1 && offset < colors.length; offset += 4) {
          colors[offset] = 254;
          expect(layer.preparePlanar(positions, colors)).toBeUndefined();
          colors[offset] = 255;
        }
        colors.fill(254);
        for (let offset = 3; count > 1 && offset < colors.length; offset += 4) {
          colors[offset] = 255;
          expect(layer.preparePlanar(positions, colors)).toBeUndefined();
          colors[offset] = 254;
        }
        expect(layer.preparePlanar(positions, colors)?.publish()).toBe(true);
        expect(takeStreamingLayerRenderData(layer)).toMatchObject({ count, transparent: true, opaque: false });
      }
    });

    it('prepares variable active prefixes without publishing count or contents before release', () => {
      layer.publishPlanar(xyz, rgba);
      const previous = takeStreamingLayerRenderData(layer);
      const shortXyz = xyz.subarray(0, 3);
      const shortRgba = rgba.subarray(0, 4);
      source.setCount(1);
      const canceled = required(layer.preparePlanar(shortXyz, shortRgba), 'Expected a prepared active prefix.');
      canceled.cancel();
      expect(canceled.publish()).toBe(false);

      const stale = required(layer.preparePlanar(shortXyz, shortRgba), 'Expected a second prepared prefix.');
      source.setCount(2);
      source.setCount(1);
      expect(stale.publish()).toBe(false);

      shortXyz[0] = 9;
      shortRgba[0] = 90;
      const prepared = required(layer.preparePlanar(shortXyz, shortRgba), 'Expected a replacement prefix.');
      expect(() => layer.preparePlanar(xyz, rgba)).toThrow(RangeError);
      shortXyz.fill(NaN);
      shortRgba.fill(255);
      expect(takeStreamingLayerRenderData(layer)).toMatchObject({
        count: 2,
        version: previous.version,
        uploadRanges: []
      });
      expect(prepared.publish()).toBe(true);
      expect(prepared.publish()).toBe(false);
      const active = takeStreamingLayerRenderData(layer);
      expect(active).toMatchObject({ capacity: 2, count: 1, planar: true, transparent: true });
      expect(active.bytes?.slice(24, 28)).toEqual(new Uint8Array([90, 20, 30, 254]));

      source.setCount(2);
      expect(source.at(0).position.toArray()).toEqual([9, 2, 3]);
      expect(source.at(1).position.toArray()).toEqual([4, 5, 6]);
    });

    function expectStale(invalidate: () => void): void {
      const prepared = required(layer.preparePlanar(xyz, rgba), 'Expected prepared cloud.');
      invalidate();
      takeStreamingLayerRenderData(layer);
      expect(prepared.publish()).toBe(false);
      expect(takeStreamingLayerRenderData(layer).uploadRanges).toEqual([]);
    }

    it('drops a preparation after source replacement', () => {
      expectStale(() => {
        layer.source = new PointBuffer({ capacity: 2 }).setCount(2);
      });
    });

    it('drops a preparation after a producer write', () => {
      expectStale(() => source.set(0, { position: [9, 9, 9] }));
    });

    it('drops a preparation after the producer count changes', () => {
      expectStale(() => source.setCount(1));
    });

    it('drops a preparation after the producer bytes escape', () => {
      expectStale(() => {
        source.mutableBytes.fill(255);
      });
    });

    it('drops a preparation after a producer handle escapes', () => {
      expectStale(() => source.at(0));
    });

    it('drops a preparation after the layer draw count changes', () => {
      expectStale(() => {
        layer.countLimit = 1;
      });
    });

    it('drops a preparation after direct publication on the same layer', () => {
      expectStale(() => layer.publish());
    });

    it('drops a preparation after a conflicting packed publication on another layer', () => {
      const other = document.createElement('nve-scene-points');
      other.source = source;
      expectStale(() => other.publish({ count: 0 }));
    });

    it('drops a preparation after a conflicting planar publication on another layer', () => {
      const other = document.createElement('nve-scene-points');
      other.source = source;
      expectStale(() => other.publishPlanar(new Float32Array(6), new Uint8Array(8)));
    });

    it('invalidates another layer’s preparation only when a shared source is published', () => {
      const other = document.createElement('nve-scene-points');
      other.source = source;
      const pending = required(layer.preparePlanar(xyz, rgba), 'Expected first prepared cloud.');
      const competing = required(other.preparePlanar(xyz.fill(11), rgba), 'Expected second prepared cloud.');
      expect(pending.publish()).toBe(true);
      expect(competing.publish()).toBe(false);
      expect(source.at(0).position.x).toBe(1);
    });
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
    expect(layer.size).toBe(3);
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
    expect(layer.sizeUnit).toBe('world');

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
