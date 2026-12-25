// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { required } from '@internals/testing';
import { getMock } from '../../../test/mocks.js';
import { createGpu, createLineItem } from '../../../test/rendering.js';
import { acquireSharedInstanceBuffer } from '../gpu/shared-instance-buffer.js';
import { LINE_VERTEX } from '../records/layouts/built-ins.js';
import { writeLineVertex } from '../records/layouts/codecs.js';
import { getInstanceAllocation } from './instance-partitions.js';
import { canRetainEmptyLine, getInitializedLineBytes, writeLineInstance } from './line-resources.js';

describe('line storage', () => {
  it('uploads only the active prefix on allocation and backfills when an override grows', () => {
    const { device } = createGpu();
    const base = createLineItem(8);
    const bytes = required(base.data.bytes, 'Expected bytes.');
    const stride = LINE_VERTEX.stride;
    const item = { ...base, data: { ...base.data, count: 3, uploadRanges: [] } };
    const allocation = getInstanceAllocation(item, device);
    const writeBuffer = getMock(device.queue, 'writeBuffer');
    const lease = acquireSharedInstanceBuffer(device, bytes, allocation);
    const resources = { instance: lease, lineUploadedByteLength: getInitializedLineBytes(item, lease) };

    expect(lease.byteLength).toBe(8 * stride);
    expect(writeBuffer).toHaveBeenCalledExactlyOnceWith(lease.buffer, 0, bytes.subarray(0, 3 * stride));
    writeBuffer.mockClear();
    const revealed = { ...base, data: { ...base.data, uploadRanges: [] } };
    writeLineInstance({ bytes, device, draws: undefined, item: revealed, resources });

    expect(writeBuffer).toHaveBeenCalledExactlyOnceWith(lease.buffer, 3 * stride, bytes.subarray(3 * stride));
    writeBuffer.mockClear();
    writeLineInstance({ bytes, device, draws: undefined, item: revealed, resources });
    expect(writeBuffer).not.toHaveBeenCalled();
    lease.release();
  });

  it('defers hidden edits until reveal and keeps the clean part of the resident prefix', () => {
    const { device } = createGpu();
    const item = createLineItem(8, 'loop');
    const bytes = required(item.data.bytes, 'Expected bytes.');
    const stride = LINE_VERTEX.stride;
    const lease = acquireSharedInstanceBuffer(device, bytes, getInstanceAllocation(item, device));
    const resources = { instance: lease, lineUploadedByteLength: getInitializedLineBytes(item, lease) };
    const writeBuffer = getMock(device.queue, 'writeBuffer');
    writeBuffer.mockClear();
    writeLineVertex(bytes, 7, { position: [50, 0, 0] });
    const hidden = {
      ...item,
      data: { ...item.data, count: 0, countLimit: 0, uploadRanges: [{ offset: 7 * stride, size: stride }] }
    };

    expect(canRetainEmptyLine(hidden, resources)).toBe(true);
    writeLineInstance({ bytes, device, draws: undefined, item: hidden, resources });
    expect(writeBuffer).not.toHaveBeenCalled();
    writeLineInstance({
      bytes,
      device,
      draws: undefined,
      item: { ...item, data: { ...item.data, uploadRanges: [] } },
      resources
    });

    expect(writeBuffer).toHaveBeenCalledExactlyOnceWith(lease.buffer, 7 * stride, bytes.subarray(7 * stride));
    lease.release();
  });

  it('keeps another layer from sharing an incompletely uploaded replacement source', () => {
    const { device } = createGpu();
    const item = createLineItem(8);
    const bytes = required(item.data.bytes, 'Expected bytes.');
    const allocation = getInstanceAllocation(item, device);
    const lease = acquireSharedInstanceBuffer(device, bytes, allocation);
    const resources = { instance: lease, lineUploadedByteLength: getInitializedLineBytes(item, lease) };
    const replacement = bytes.slice();
    writeLineVertex(replacement, 0, { position: [50, 0, 0] });
    expect(lease.tryReassign(replacement)).toBe(true);

    const writeBuffer = getMock(device.queue, 'writeBuffer');
    writeBuffer.mockClear();
    const hidden = { ...item, data: { ...item.data, bytes: replacement, count: 0, countLimit: 0 } };
    writeLineInstance({ bytes: replacement, device, draws: undefined, item: hidden, resources });
    expect(writeBuffer).not.toHaveBeenCalled();

    const other = acquireSharedInstanceBuffer(device, replacement, allocation);
    expect(other.buffer).not.toBe(lease.buffer);
    expect(writeBuffer).toHaveBeenCalledExactlyOnceWith(other.buffer, 0, replacement);

    expect(lease.tryReassign(replacement)).toBe(true);
    lease.release();
    const shared = acquireSharedInstanceBuffer(device, replacement, allocation);
    expect(shared.buffer).toBe(other.buffer);
    shared.release();
    other.release();
  });
});
