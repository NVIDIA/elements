// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { required } from '@internals/testing';
import { LINE_VERTEX, POINT, TRIANGLE_VERTEX, vertexOffset } from '../../records/layouts/built-ins.js';
import { writeLineVertex, writePoint } from '../../records/layouts/codecs.js';
import { packed } from '../../records/layouts/define-layout.js';
import { INVALID_RECORD, OPAQUE_RECORD, TRANSPARENT_RECORD } from '../../records/storage.js';
import { lineRecordFlags } from '../lines/data.js';
import { VertexStreamBuffer } from './vertex-stream.js';

describe('vertex stream buffer', () => {
  it('copies replacement bytes, retains fitting count, and resets an oversized count', () => {
    const source = new Uint8Array(POINT.stride * 2);
    writePoint(source, 0, { position: [1, 2, 3] });
    writePoint(source, 1, { position: [4, 5, 6] });
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(source);
    stream.setCount(1);
    source.fill(0);
    expect(stream.toRenderData().count).toBe(1);
    stream.replace(new Uint8Array(POINT.stride));
    expect(stream.count).toBe(1);
    stream.replace(new Uint8Array(POINT.stride * 2));
    stream.setCount(2);
    stream.replace(new Uint8Array(POINT.stride));
    expect(stream.count).toBeUndefined();
  });

  it('reuses same-capacity owned storage and replaces it after capacity changes', () => {
    const source = new Uint8Array(POINT.stride * 2);
    writePoint(source, 0, { position: [1, 2, 3] });
    writePoint(source, 1, { position: [4, 5, 6] });
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(source);
    const initialUpload = stream.getUploadBytes();

    writePoint(source, 0, { color: [1, 1, 1, 0.5], position: [7, 8, 9] });
    stream.replace(source);
    expect(stream.getUploadBytes()).toBe(initialUpload);
    expect(new DataView(required(initialUpload, 'Expected initial upload bytes.').buffer).getFloat32(0, true)).toBe(7);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: true, transparent: true });

    const largerSource = new Uint8Array(POINT.stride * 3);
    for (let index = 0; index < 3; index += 1) writePoint(largerSource, index, { position: [index, 0, 0] });
    stream.replace(largerSource);
    expect(stream.getUploadBytes()).not.toBeNull();
    expect(stream.getUploadBytes()).not.toBe(initialUpload);
  });

  it('revalidates default line records on replacement and commit without changing capacity', () => {
    const source = new Uint8Array(LINE_VERTEX.stride * 2);
    writeLineVertex(source, 0, { position: [1, 2, 3], color: [1, 1, 1, 1] });
    writeLineVertex(source, 1, { position: [4, 5, 6], color: [1, 1, 1, 0.5] });
    const stream = new VertexStreamBuffer(LINE_VERTEX);

    stream.replace(source);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: true, transparent: true });

    writeLineVertex(source, 0, { position: [7, 8, 9], color: [1, 1, 1, 0.5] });
    stream.replace(source);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: false, transparent: true });

    new DataView(source.buffer).setFloat32(0, Number.NaN, true);
    stream.commit(0, 1);
    expect(stream.ready).toBe(false);
    writeLineVertex(source, 0, { position: [10, 11, 12], color: [1, 1, 1, 1] });
    stream.commit(0, 1);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: true, transparent: true });
  });

  it('rebuilds default line summaries after widespread classification changes', () => {
    const count = 1_100;
    const opaque = new Uint8Array(LINE_VERTEX.stride * count);
    const transparent = new Uint8Array(LINE_VERTEX.stride * count);
    for (let index = 0; index < count; index += 1) {
      writeLineVertex(opaque, index, { position: [index, 0, 0], color: [1, 1, 1, 1] });
      writeLineVertex(transparent, index, { position: [index, 0, 0], color: [1, 1, 1, 0.5] });
    }
    const stream = new VertexStreamBuffer(LINE_VERTEX);
    stream.replace(opaque);
    stream.replace(transparent);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: false, transparent: true });
  });

  it('falls back to the source bytes when prepared layouts differ', () => {
    const source = new Uint8Array(LINE_VERTEX.stride * 2);
    writeLineVertex(source, 0, { position: [1, 2, 3] });
    writeLineVertex(source, 1, { position: [4, 5, 6] });
    const stream = new VertexStreamBuffer(LINE_VERTEX);
    stream.replace(source);
    const prepared = stream.createPreparedSnapshot();
    if (!prepared) throw new Error('Expected a prepared snapshot.');
    const target = new VertexStreamBuffer(POINT);
    target.replace(new Uint8Array(POINT.stride), undefined, prepared);
    expect(target.capacity).toBe(1);
  });

  it('revalidates custom record rules during replacement and ranged commits', () => {
    const source = new Uint8Array(POINT.stride * 2);
    writePoint(source, 0, { position: [1, 2, 3] });
    writePoint(source, 1, { position: [4, 5, 6] });
    const stream = new VertexStreamBuffer(POINT, {
      classify(records, byteOffset) {
        if (records.getUint8(byteOffset + vertexOffset.color) === 0) return INVALID_RECORD;
        return byteOffset === 0 ? OPAQUE_RECORD : TRANSPARENT_RECORD;
      }
    });

    stream.replace(source);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: true, transparent: true });

    source[vertexOffset.color] = 0;
    stream.replace(source);
    expect(stream.ready).toBe(false);

    writePoint(source, 0, { position: [7, 8, 9] });
    stream.commit(0, 1);
    expect(stream.toRenderData('read')).toMatchObject({ ready: true, opaque: true });
  });

  it('revalidates no-color layouts and reports empty, count, and range edge cases', () => {
    const noColor = packed('nve.test-no-color-revalidation', { position: 'f32x3' }).layout;
    const noColorSource = new Uint8Array(noColor.stride);
    const noColorStream = new VertexStreamBuffer(noColor);
    noColorStream.replace(noColorSource);
    noColorStream.replace(noColorSource);
    noColorStream.commit(0, 1);
    expect(noColorStream.toRenderData('read')).toMatchObject({
      opaque: true,
      transparent: false
    });
    expect(noColorStream.getUploadBytes()).not.toBeNull();

    const customNoColorStream = new VertexStreamBuffer(noColor, { classify: () => OPAQUE_RECORD });
    customNoColorStream.replace(noColorSource);
    customNoColorStream.replace(noColorSource);
    expect(customNoColorStream.toRenderData('read')).toMatchObject({
      opaque: true,
      transparent: false
    });

    const empty = new VertexStreamBuffer(POINT);
    empty.replace(new Uint8Array());
    expect(empty.toRenderData('read')).toMatchObject({ ready: true, capacity: 0 });

    const triangles = new VertexStreamBuffer(TRIANGLE_VERTEX, { requireCountMultipleOf: 3 });
    triangles.replace(new Uint8Array(TRIANGLE_VERTEX.stride * 4));
    triangles.setCount(1);
    expect(triangles.hasCountIssue()).toBe(true);
    expect(() => triangles.commit(-1)).toThrow(RangeError);
    expect(() => triangles.commit(0, 5)).toThrow(RangeError);

    const uninitialized = new VertexStreamBuffer(POINT);
    expect(uninitialized.getUploadBytes()).toBeNull();
  });

  it('rebuilds summaries after widespread same-capacity classification changes', () => {
    const count = 1_100;
    const opaque = new Uint8Array(POINT.stride * count);
    const transparent = new Uint8Array(POINT.stride * count);
    for (let index = 0; index < count; index += 1) {
      writePoint(opaque, index, { position: [index, 0, 0] });
      writePoint(transparent, index, { color: [1, 1, 1, 0.5], position: [index, 0, 0] });
    }
    const stream = new VertexStreamBuffer(POINT);

    stream.replace(opaque);
    stream.replace(transparent);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: false, transparent: true });

    stream.replace(opaque);
    expect(stream.toRenderData('read')).toMatchObject({ opaque: true, transparent: false });
  });

  it.each([
    ['packed points', POINT, {}],
    ['default lines', LINE_VERTEX, {}],
    [
      'custom points',
      POINT,
      {
        classify: (records: DataView, offset: number) =>
          records.getUint8(offset + vertexOffset.color + 3) === 255 ? OPAQUE_RECORD : TRANSPARENT_RECORD
      }
    ]
  ] as const)('batches %s commits and isolates prepared summaries', (_name, layout, options) => {
    const count = 4353;
    const source = new Uint8Array(layout.stride * count);
    const write = layout === LINE_VERTEX ? writeLineVertex : writePoint;
    for (let index = 0; index < count; index += 1) write(source, index, { position: [index, 0, 0] });
    const stream = new VertexStreamBuffer(layout, options);
    stream.replace(source);
    stream.takeUploadRanges();

    for (let index = 0; index < count; index += 1) {
      write(source, index, { position: [index, 0, 0], color: [1, 1, 1, 0.5] });
    }
    stream.commit();
    const prepared = required(stream.createPreparedSnapshot(), 'Expected a prepared vertex snapshot.');
    const sibling = new VertexStreamBuffer(layout, options);
    sibling.replace(source, undefined, prepared);

    write(source, 255, { position: [255, 0, 0] });
    write(source, 256, { position: [256, 0, 0] });
    new DataView(source.buffer).setFloat32(256 * layout.stride, Number.NaN, true);
    stream.commit(255, 2);
    stream.setCount(256);
    expect(stream.ready).toBe(true);
    stream.setCount(257);
    expect(stream.ready).toBe(false);
    expect(stream.hasOpacity(257)).toBe(true);
    expect(stream.hasOpacity(257, true)).toBe(true);
    expect(sibling.toRenderData('read')).toMatchObject({
      ready: true,
      opaque: false,
      transparent: true
    });

    write(source, 256, { position: [256, 0, 0] });
    stream.commit(256, 1);
    expect(stream.ready).toBe(true);
    expect(stream.takeUploadRanges()).toEqual([{ offset: 0, size: source.byteLength }]);
  });

  it('validates stride and recovers a touched range through commit', () => {
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(new Uint8Array(1));
    expect(stream.toRenderData().ready).toBe(false);
    expect(stream.getUploadBytes()).toBeNull();
    const source = new Uint8Array(POINT.stride);
    writePoint(source, 0, { position: [1, 2, 3], color: [1, 1, 1, 0.5] });
    stream.replace(source);
    source[0] = 9;
    stream.commit(0, 1);
    expect(stream.toRenderData()).toMatchObject({ opaque: false, transparent: true });
    expect(stream.toRenderData().uploadRanges).toEqual([]);
  });

  it('reports triangle divisibility without throwing from count assignment', () => {
    const stream = new VertexStreamBuffer(TRIANGLE_VERTEX, { requireCountMultipleOf: 3 });
    stream.replace(new Uint8Array(16 * 4));
    stream.setCount(1);
    const data = stream.toRenderData();
    expect(data.ready).toBe(false);
    expect(stream.getIssues().has('triangles-count')).toBe(true);
  });

  it('validates divisors, sources, counts, and commit bounds', () => {
    expect(() => new VertexStreamBuffer(POINT, { requireCountMultipleOf: 0 })).toThrow(RangeError);
    const stream = new VertexStreamBuffer(POINT);
    expect(() => stream.replace([] as unknown as ArrayBufferView)).toThrow(TypeError);
    stream.replace(null);
    expect(() => stream.commit()).not.toThrow();
    expect(() => stream.setCount(-1)).toThrow(RangeError);
    expect(() => stream.setCount(0.5)).toThrow(RangeError);
    expect(() => stream.setCount(1)).toThrow(RangeError);
    expect(() => stream.commit(1)).not.toThrow();
    expect(() => stream.commit(-1)).not.toThrow();
  });

  it('validates nonfinite positions and recovers touched records', () => {
    const source = new Uint8Array(POINT.stride * 2);
    writePoint(source, 0, { position: [1, 2, 3] });
    writePoint(source, 1, { position: [4, 5, 6] });
    new DataView(source.buffer).setFloat32(0, Number.NaN, true);
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(source);
    expect(stream.ready).toBe(false);
    writePoint(source, 0, { position: [7, 8, 9] });
    stream.commit(0);
    expect(stream.ready).toBe(true);
    expect(stream.toRenderData().count).toBe(2);
  });

  it('preserves hidden and mixed line styles and rejects a later invalid vertex atomically', () => {
    const bytes = new Uint8Array(LINE_VERTEX.stride * 3);
    const stream = new VertexStreamBuffer(LINE_VERTEX, { classify: lineRecordFlags });
    const publication = { bytes, activeCount: 3, ranges: [{ start: 0, count: 3 }] };
    for (let index = 0; index < 3; index++) writeLineVertex(bytes, index, { position: [index, 0, 0] });
    stream.replace(bytes);
    stream.takeUploadRanges();
    for (let index = 0; index < 3; index++) writeLineVertex(bytes, index, { position: [index, 0, 0], width: 0 });
    expect(stream.capturePublication(publication)).toBe(true);
    expect(stream.toRenderData()).toMatchObject({ ready: true, opaque: false, transparent: false });
    writeLineVertex(bytes, 0, { position: [0, 0, 0] });
    writeLineVertex(bytes, 1, { position: [1, 0, 0], color: [1, 1, 1, 0.5] });
    const view = new DataView(bytes.buffer);
    view.setFloat32(2 * LINE_VERTEX.stride, Number.NaN, true);
    expect(stream.capturePublication(publication)).toBe(false);
    expect(stream.toRenderData()).toMatchObject({ ready: true, opaque: false, transparent: false, uploadRanges: [] });
    view.setFloat32(2 * LINE_VERTEX.stride, 2, true);
    expect(stream.capturePublication(publication)).toBe(true);
    expect(stream.toRenderData()).toMatchObject({ ready: true, opaque: true, transparent: true });
    expect(stream.hasTransparency(1)).toBe(false);
  });

  it('should ignore invalid records beyond the explicit count until activated', () => {
    const source = new Uint8Array(LINE_VERTEX.stride * 2);
    writeLineVertex(source, 0, { position: [0, 0, 0] });
    const stream = new VertexStreamBuffer(LINE_VERTEX, { classify: lineRecordFlags });
    stream.replace(source);
    stream.setCount(1);
    expect(stream.toRenderData()).toMatchObject({ count: 1, ready: true });
    stream.setCount(2);
    expect(stream.toRenderData()).toMatchObject({ count: 0, ready: false });
    writeLineVertex(source, 1, { position: [1, 0, 0] });
    stream.commit(1, 1);
    expect(stream.toRenderData()).toMatchObject({ count: 2, ready: true });
  });

  it('handles byte-offset views, alpha prefixes, and specialized layouts', () => {
    const source = new Uint8Array(POINT.stride + 4);
    writePoint(source, 0, { position: [1, 2, 3], color: [1, 1, 1, 0.5] });
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(source.subarray(0, POINT.stride));
    stream.setCount(0);
    expect(stream.toRenderData().transparent).toBe(false);
    stream.setCount(1);
    expect(stream.toRenderData()).toMatchObject({ opaque: false, transparent: true });
    const lineStream = new VertexStreamBuffer(LINE_VERTEX);
    lineStream.replace(new Uint8Array(LINE_VERTEX.stride * 3));
    expect(lineStream.capacity).toBe(3);
    const triangleStream = new VertexStreamBuffer(TRIANGLE_VERTEX);
    triangleStream.replace(new Uint8Array(TRIANGLE_VERTEX.stride * 3));
    expect(triangleStream.capacity).toBe(3);
    const noColor = packed('nve.test-no-color', { position: 'f32x3' }).layout;
    const noColorStream = new VertexStreamBuffer(noColor);
    noColorStream.replace(new Uint8Array(12));
    expect(noColorStream.toRenderData()).toMatchObject({ opaque: true, transparent: false });
  });

  it('classifies opaque, translucent, mixed, and zero-alpha streams', () => {
    const source = new Uint8Array(POINT.stride * 2);
    writePoint(source, 0, { color: [1, 1, 1, 1], position: [0, 0, 0] });
    writePoint(source, 1, { color: [1, 1, 1, 0.5], position: [1, 0, 0] });
    const stream = new VertexStreamBuffer(POINT);

    stream.replace(source);
    stream.setCount(1);
    expect(stream.toRenderData()).toMatchObject({ opaque: true, transparent: false });
    stream.setCount(2);
    expect(stream.toRenderData()).toMatchObject({ opaque: true, transparent: true });

    writePoint(source, 0, { color: [1, 1, 1, 0], position: [0, 0, 0] });
    stream.commit(0, 1);
    stream.setCount(1);
    expect(stream.toRenderData()).toMatchObject({ opaque: false, transparent: true });
  });

  it('supports zero commits and preserves the previous count when assigning the same value', () => {
    const source = new Uint8Array(POINT.stride);
    writePoint(source, 0, { position: [0, 0, 0] });
    const stream = new VertexStreamBuffer(POINT);
    stream.replace(source);
    stream.setCount(1);
    const version = stream.getVersion();
    stream.setCount(1);
    stream.commit(0, 0);
    expect(stream.getVersion()).toBe(version);
  });
});
