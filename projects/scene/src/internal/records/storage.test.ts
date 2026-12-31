// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { VertexStreamBuffer } from '../layers/streaming/vertex-stream.js';
import { POINT } from './layouts/built-ins.js';
import { assertCommitRange, getArrayBufferViewBytes } from './storage.js';

describe('record storage views and ranges', () => {
  it('borrows exactly a subview rather than copying or exposing its surrounding allocation', () => {
    const buffer = new ArrayBuffer(32);
    const view = new DataView(buffer, 8, 12);
    const bytes = getArrayBufferViewBytes(view);
    expect(bytes.buffer).toBe(buffer);
    expect(bytes.byteOffset).toBe(8);
    expect(bytes.byteLength).toBe(12);
    bytes[0] = 99;
    expect(view.getUint8(0)).toBe(99);
  });

  it('allows an empty commit at capacity while rejecting invalid starts and overflowing counts', () => {
    expect(() => assertCommitRange(4, 0, 4)).not.toThrow();
    expect(() => assertCommitRange(4, undefined, 4)).not.toThrow();
    expect(() => assertCommitRange(1, 3, 4)).not.toThrow();
    for (const start of [-1, 0.5, 5, NaN, Infinity]) expect(() => assertCommitRange(start, 0, 4)).toThrow(RangeError);
    for (const count of [-1, 0.5, 4, NaN, Infinity]) expect(() => assertCommitRange(1, count, 4)).toThrow(RangeError);
  });
});

describe('packed record ownership', () => {
  it('reuses equal capacity until a snapshot escapes and detaches once on write', () => {
    const records = new VertexStreamBuffer(POINT);
    const source = new Uint8Array(POINT.stride);
    records.replace(source);
    const first = records.getUploadBytes();
    source[0] = 12;
    records.replace(source);
    expect(records.getUploadBytes()).toBe(first);
    const snapshot = records.createPreparedSnapshot();
    expect(snapshot?.bytes).toBe(first);
    source[0] = 23;
    records.commit();
    const detached = records.getUploadBytes();
    expect(detached).not.toBe(first);
    expect(detached?.[0]).toBe(23);
    expect(snapshot?.bytes[0]).toBe(12);
    records.commit();
    expect(records.getUploadBytes()).toBe(detached);
  });

  it('detaches shared indexes for planar data and shared bytes on the next packed edit', () => {
    const owner = new VertexStreamBuffer(POINT);
    const peer = new VertexStreamBuffer(POINT);
    const source = new Uint8Array(2 * POINT.stride);
    owner.replace(source);
    const snapshot = owner.createPreparedSnapshot();
    if (!snapshot) throw new Error('Expected an owned capture.');
    peer.replace(source, 2, snapshot);
    const xyz = new Float32Array([1, 2, 3, 4, 5, 6]);
    expect(owner.capturePlanes({ xyz, rgba: new Uint8Array(8).fill(255) }, 2)).toBeDefined();
    expect(owner.createPreparedSnapshot()).toBeNull();
    expect(owner.hasOpacity(2)).toBe(true);
    expect(peer.hasOpacity(2)).toBe(false);
    new DataView(source.buffer).setFloat32(0, NaN, true);
    owner.commit(0, 1);
    expect(owner.ready).toBe(false);
    expect(peer.ready).toBe(true);
    expect(peer.getUploadBytes()).toEqual(new Uint8Array(source.length));
    source.fill(0);
    owner.commit(0, 1);
    expect(owner.ready).toBe(true);
    expect(owner.getUploadBytes()?.[POINT.stride + 15]).toBe(255);
    expect(peer.getUploadBytes()).toBe(snapshot.bytes);
  });

  it('preserves shared captures across replacement, adoption and clear', () => {
    const owner = new VertexStreamBuffer(POINT);
    const peer = new VertexStreamBuffer(POINT);
    const source = new Uint8Array(POINT.stride);
    expect(owner.createPreparedSnapshot()).toBeNull();
    owner.replace(source);
    const snapshot = owner.createPreparedSnapshot();
    if (!snapshot) throw new Error('Expected an owned capture.');
    peer.replace(source, 1, snapshot);
    expect(peer.getUploadBytes()).toBe(snapshot.bytes);
    source[0] = 42;
    owner.replace(source);
    expect(owner.getUploadBytes()).not.toBe(snapshot.bytes);
    expect(peer.getUploadBytes()?.[0]).toBe(0);
    peer.replace(null);
    expect(peer.getUploadBytes()).toBeNull();
    expect(peer.createPreparedSnapshot()).toBeNull();
    expect(snapshot.bytes[0]).toBe(0);
  });
});
