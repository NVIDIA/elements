// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getMock } from '../../../../test/mocks.js';
import { configureSceneTesting, resetSceneTesting } from '../../../../test/platform.js';
import { createGpu, createLabelItem } from '../../../../test/rendering.js';
import { requiredAt } from '../../../../test/values.js';
import { supportsSceneTextureUpload } from '../../gpu/platform.js';
import { identityMat4 } from '../../math/mat4.js';
import { LABEL } from '../../records/layouts/built-ins.js';
import type { LabelRenderItem } from '../../rendering/render-items.js';
import { LabelBuffer } from './buffer.js';
import { getLabelFontAtlas } from './font/atlas.js';
import { createLabelGlyphRun, LABEL_GLYPH_STRIDE } from './glyph-run.js';
import { publishLabelLayer, labelLayers } from './layer-state.js';
import { MAX_LABEL_TEXT_UNITS } from './limits.js';
import { LabelRenderer } from './renderer.js';

const frame = { pixelRatio: 1, viewportHeight: 100, viewportWidth: 200 };

let renderer: LabelRenderer | undefined;
afterEach(() => {
  renderer?.disconnect();
  renderer = undefined;
  resetSceneTesting();
});

describe('LabelRenderer', () => {
  it.each(['buffer', 'binding'] as const)('caps spare record capacity and uploads to the device %s limit', limit => {
    const gpu = createGpu();
    Object.defineProperty(gpu.device, 'limits', {
      value: {
        maxBufferSize: limit === 'buffer' ? 256 : 65_536,
        maxStorageBufferBindingSize: limit === 'binding' ? 256 : 65_536
      }
    });
    const onFailure = vi.fn();
    renderer = new LabelRenderer(gpu.device, { onFailure });
    const initial = createLabelItem();
    const source = new LabelBuffer({
      capacity: 256,
      records: [{ text: 'A' }, ...Array.from({ length: 8 }, () => ({ text: '' }))]
    });
    labelLayers.setSource(initial.layer, source);
    labelLayers.setCount(initial.layer, 1);
    const item = { ...initial, data: labelLayers.take(initial.layer) };
    const start = gpu.buffers.length;
    renderer.prepare(item, identityMat4(), frame);
    const label = requiredAt(gpu.buffers, start);
    expect(label.size).toBe(240);
    expect(gpu.buffers.every(buffer => buffer.size <= 256)).toBe(true);
    expect(getMock(gpu.device.queue, 'writeBuffer').mock.calls.find(call => call[0] === label)?.[2].byteLength).toBe(
      240
    );
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    const dirty = {
      ...item,
      data: {
        ...item.data,
        uploadRanges: [
          { offset: 224, size: 64 },
          { offset: 512, size: 32 }
        ]
      }
    };
    renderer.prepare(dirty, identityMat4(), frame);
    expect(
      getMock(gpu.device.queue, 'writeBuffer')
        .mock.calls.filter(call => call[0] === label)
        .map(call => [call[1], call[2].byteLength])
    ).toEqual([[224, 16]]);
    const grown = { ...item, data: { ...item.data, count: Math.floor(256 / LABEL.stride) } };
    renderer.prepare(grown, identityMat4(), frame);
    expect(renderer.readyFor(grown)).toBe(true);
    const errors: HTMLElementEventMap['nve-scene-error'][] = [];
    item.layer.addEventListener('nve-scene-error', event => errors.push(event));
    renderer.prepare(
      { ...grown, data: { ...grown.data, count: Math.floor(256 / LABEL.stride) + 1 } },
      identityMat4(),
      frame
    );
    expect(errors.at(-1)?.detail.code).toBe('label-text-limit');
    expect(onFailure).not.toHaveBeenCalled();
    renderer.prepare(item, identityMat4(), frame);
    vi.mocked(gpu.pass.draw).mockClear();
    renderer.draw(gpu.pass, item);
    expect(gpu.pass.draw).toHaveBeenCalledWith(6);
  });

  it('caps record allocation at the package limit when the CPU source reserves more capacity', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const item = createLabelItem('A');
    labelLayers.setSource(item.layer, new LabelBuffer({ capacity: 100_000, records: [{ text: 'A' }] }));
    renderer.prepare({ ...item, data: labelLayers.take(item.layer) }, identityMat4(), frame);
    expect(gpu.buffers[0]?.size).toBe(65_536 * LABEL.stride);
  });
  it.each(['package', 'buffer', 'binding'] as const)(
    'rejects the %s glyph budget before GPU allocation and recovers on valid text',
    budget => {
      const gpu = createGpu();
      const onFailure = vi.fn();
      if (budget !== 'package') {
        Object.defineProperty(gpu.device, 'limits', {
          value: {
            maxBufferSize: budget === 'buffer' ? 72 : 1024,
            maxStorageBufferBindingSize: budget === 'binding' ? 72 : 1024
          }
        });
      }
      renderer = new LabelRenderer(gpu.device, { onFailure });
      const item = createLabelItem(budget === 'package' ? 'A'.repeat(MAX_LABEL_TEXT_UNITS + 1) : 'AAA');
      const errors: HTMLElementEventMap['nve-scene-error'][] = [];
      item.layer.addEventListener('nve-scene-error', event => errors.push(event));
      const allocationCount = gpu.buffers.length;
      renderer.prepare(item, identityMat4(), frame);
      expect(gpu.buffers).toHaveLength(allocationCount);
      expect(errors.at(-1)?.detail.code).toBe('label-text-limit');
      expect(onFailure).not.toHaveBeenCalled();
      expect(renderer.readyFor(item)).toBe(true);
      renderer.draw(gpu.pass, item);
      expect(gpu.pass.draw).not.toHaveBeenCalled();
      const valid = { ...item, data: { ...item.data, texts: ['A'], textVersion: item.data.textVersion + 1 } };
      renderer.prepare(valid, identityMat4(), frame);
      expect(renderer.readyFor(valid)).toBe(true);
      renderer.draw(gpu.pass, valid);
      expect(gpu.pass.draw).toHaveBeenCalledWith(6);
    }
  );

  it('keeps rounded glyph capacity within the device storage binding limit', () => {
    const gpu = createGpu();
    Object.defineProperty(gpu.device, 'limits', {
      value: { maxBufferSize: 1024, maxStorageBufferBindingSize: 108 }
    });
    renderer = new LabelRenderer(gpu.device);
    const item = createLabelItem('AAA');
    renderer.prepare(item, identityMat4(), frame);
    expect(gpu.buffers.at(-1)?.size).toBe(108);
    renderer.draw(gpu.pass, item);
    expect(gpu.pass.draw).toHaveBeenCalledWith(18);
  });

  it('invalidates cached prefix budgets when published text changes within the same array', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const initial = createLabelItem('A');
    const texts = ['A', 'B'];
    const item = { ...initial, data: { ...initial.data, texts, count: 1 } };
    renderer.prepare(item, identityMat4(), frame);
    const empty = { ...item, data: { ...item.data, count: 0 } };
    renderer.prepare(empty, identityMat4(), frame);
    renderer.prepare(item, identityMat4(), frame);
    texts[0] = 'A'.repeat(MAX_LABEL_TEXT_UNITS + 1);
    const changed = { ...item, data: { ...item.data, textVersion: item.data.textVersion + 1 } };
    vi.mocked(gpu.pass.draw).mockClear();
    const errors: HTMLElementEventMap['nve-scene-error'][] = [];
    item.layer.addEventListener('nve-scene-error', event => errors.push(event));
    renderer.prepare(changed, identityMat4(), frame);
    renderer.draw(gpu.pass, changed);
    expect(gpu.pass.draw).not.toHaveBeenCalled();
    expect(errors.at(-1)?.detail.code).toBe('label-text-limit');
    texts[0] = 'A';
    const recovered = { ...changed, data: { ...changed.data, textVersion: changed.data.textVersion + 1 } };
    renderer.prepare(recovered, identityMat4(), frame);
    renderer.draw(gpu.pass, recovered);
    expect(gpu.pass.draw).toHaveBeenCalledWith(6);
  });

  it('recovers skipped record uploads after rejecting an equal-glyph edit above the text-unit budget', () => {
    const gpu = createGpu();
    Object.defineProperty(gpu.device, 'limits', {
      value: { maxBufferSize: 1024, maxStorageBufferBindingSize: 3 * LABEL_GLYPH_STRIDE }
    });
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['A', 'B', 'C']);
    const errors: HTMLElementEventMap['nve-scene-error'][] = [];
    item.layer.addEventListener('nve-scene-error', event => errors.push(event));
    renderer.prepare(item, identityMat4(), frame);
    const glyph = gpu.buffers.at(-1);
    const records = gpu.buffers[0];
    const first = source.at(0);
    first.position.x = 1;
    publishLabelLayer(item.layer, { start: 0, count: 1 });
    renderer.prepare(snapshot(item), identityMat4(), frame);
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();

    first.position.x = 5;
    source.at(2).text = ' C';
    publishLabelLayer(item.layer, { start: 0, count: 3 });
    const rejected = snapshot(item);
    renderer.prepare(rejected, identityMat4(), frame);
    renderer.draw(gpu.pass, rejected);
    expect(errors.at(-1)?.detail.code).toBe('label-text-limit');
    expect(writes).not.toHaveBeenCalled();
    expect(gpu.pass.draw).not.toHaveBeenCalled();

    labelLayers.setCount(item.layer, 2);
    source.at(1).text = 'D';
    publishLabelLayer(item.layer, { start: 1, count: 1 });
    const recovered = snapshot(item);
    renderer.prepare(recovered, identityMat4(), frame);
    expect(renderer.readyFor(recovered)).toBe(true);
    expect(bufferUploadRanges(gpu, glyph)).toEqual([[LABEL_GLYPH_STRIDE, LABEL_GLYPH_STRIDE]]);
    expect(bufferUploadRanges(gpu, records)).toEqual([[0, 3 * LABEL.stride]]);
    const bytes = writes.mock.calls.find(([buffer]) => buffer === records)?.[2];
    if (!bytes) throw new Error('Recovery record upload is unavailable.');
    expect(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getFloat32(0, true)).toBe(5);
  });

  it('ignores a stale scheduling failure without removing the latest pending glyph task', async () => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    const onFailure = vi.fn();
    const yields = controlledLabelYields();
    renderer = new LabelRenderer(gpu.device, { requestRender, onFailure });
    const { item, source } = createLabelTestItem(['A'.repeat(9000)]);
    renderer.prepare(item, identityMat4(), frame);
    renderer.prepare(item, identityMat4(), frame);
    expect(yields).toHaveLength(1);
    source.at(0).text = 'B'.repeat(9001);
    publishLabelLayer(item.layer, { start: 0, count: 1 });
    const latest = snapshot(item);
    renderer.prepare(latest, identityMat4(), frame);
    expect(yields).toHaveLength(2);
    requiredAt(yields, 0).reject(new Error('obsolete label failure'));
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(onFailure).not.toHaveBeenCalled();
    expect(requestRender).not.toHaveBeenCalled();
    renderer.prepare(latest, identityMat4(), frame);
    expect(yields).toHaveLength(2);
    configureSceneTesting({ yieldForPreparation: async () => undefined });
    requiredAt(yields, 1).resolve();
    await vi.waitFor(() => expect(requestRender).toHaveBeenCalledOnce());
    expect(renderer.readyFor(latest)).toBe(true);
    renderer.draw(gpu.pass, latest);
    expect(gpu.pass.draw).toHaveBeenCalledWith(54006);
  });

  it('discards an obsolete glyph task after publication and before preparing the next frame', async () => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    const yields = controlledLabelYields();
    renderer = new LabelRenderer(gpu.device, { requestRender });
    const { item, source } = createLabelTestItem(['A', 'B']);
    renderer.prepare(item, identityMat4(), frame);
    const glyph = gpu.buffers.at(-1);
    source.at(0).text = 'A'.repeat(20_000);
    publishLabelLayer(item.layer, { start: 0, count: 1 });
    const longer = snapshot(item);
    renderer.prepare(longer, identityMat4(), frame);
    expect(renderer.readyFor(longer)).toBe(false);
    yields[0]?.resolve();
    await vi.waitFor(() => expect(yields).toHaveLength(2));

    source.at(0).text = 'Z';
    publishLabelLayer(item.layer, { start: 0, count: 1 });
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    configureSceneTesting({ yieldForPreparation: async () => undefined });
    yields[1]?.resolve();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(writes).not.toHaveBeenCalled();
    expect(requestRender).not.toHaveBeenCalled();

    const latest = snapshot(item);
    renderer.prepare(latest, identityMat4(), frame);
    expect(renderer.readyFor(latest)).toBe(true);
    expect(
      writes.mock.calls.filter(([buffer]) => buffer === glyph).map(([, offset, bytes]) => [offset, bytes])
    ).toEqual([[0, createLabelGlyphRun(['Z'], 1, getLabelFontAtlas()).bytes]]);
    renderer.draw(gpu.pass, latest, 12);
    expect(gpu.pass.draw).toHaveBeenCalledWith(12);
  });

  it('reports a current glyph preparation failure once and permits a fresh attempt', async () => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    const onFailure = vi.fn();
    const yields = controlledLabelYields();
    renderer = new LabelRenderer(gpu.device, { requestRender, onFailure });
    const item = createLabelItem('A'.repeat(9000));
    renderer.prepare(item, identityMat4(), frame);
    const error = new Error('current label failure');
    requiredAt(yields, 0).reject(error);
    await vi.waitFor(() => expect(onFailure).toHaveBeenCalledExactlyOnceWith(error));
    configureSceneTesting({ yieldForPreparation: async () => undefined });
    renderer.prepare(item, identityMat4(), frame);
    await vi.waitFor(() => expect(requestRender).toHaveBeenCalledOnce());
    expect(renderer.readyFor(item)).toBe(true);
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it.each(['suspend', 'prune', 'disconnect'] as const)('cancels pending glyph work on %s', async stop => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    const onFailure = vi.fn();
    const yields = controlledLabelYields();
    renderer = new LabelRenderer(gpu.device, { requestRender, onFailure });
    const item = createLabelItem('A'.repeat(9000));
    renderer.prepare(item, identityMat4(), frame);
    if (stop === 'prune') renderer.prune(new Set());
    else if (stop === 'disconnect') renderer.disconnect();
    else renderer.prepare({ ...item, data: { ...item.data, ready: false } }, identityMat4(), frame);
    const allocations = gpu.buffers.length;
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    requiredAt(yields, 0).resolve();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(gpu.buffers).toHaveLength(allocations);
    expect(getMock(gpu.device.queue, 'writeBuffer')).not.toHaveBeenCalled();
    expect(requestRender).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
    if (stop === 'disconnect') renderer = undefined;
  });

  it('prepares six vertices per visible glyph and caches draw bind groups', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const item = createLabelItem('robot');
    expect(renderer.readyFor(item)).toBe(false);
    renderer.prepare(item, identityMat4(), { pixelRatio: 2, viewportHeight: 100, viewportWidth: 200 });
    expect(renderer.readyFor(item)).toBe(true);
    renderer.draw(gpu.pass, item);
    expect(gpu.pass.draw).toHaveBeenCalledWith(30);
    const liveBuffers = gpu.buffers.filter(buffer => buffer.destroy.mock.calls.length === 0);
    const allocations = gpu.buffers.length;
    const groups = getMock(gpu.device, 'createBindGroup').mock.calls.length;
    renderer.prepare(item, identityMat4(), { pixelRatio: 2, viewportHeight: 100, viewportWidth: 200 });
    renderer.draw(gpu.pass, item);
    expect(gpu.buffers).toHaveLength(allocations);
    expect(getMock(gpu.device, 'createBindGroup')).toHaveBeenCalledTimes(groups);
    renderer.draw(gpu.pass, item, 9);
    expect(getMock(gpu.device.queue, 'writeBuffer')).toHaveBeenLastCalledWith(
      expect.anything(),
      160,
      new Uint32Array([9])
    );
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(30);
    renderer.prune(new Set([item.layer]));
    expect(liveBuffers.every(buffer => buffer.destroy.mock.calls.length === 0)).toBe(true);
    renderer.prune(new Set());
    for (const buffer of gpu.buffers) expect(buffer.destroy).toHaveBeenCalledTimes(1);
    expect(gpu.textures[0]?.destroy).not.toHaveBeenCalled();
  });

  it('treats empty text as ready and emits no color or pick draw', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const item = createLabelItem('');
    expect(renderer.readyFor(item)).toBe(true);
    renderer.prepare(item, identityMat4(), { pixelRatio: 1, viewportHeight: 10, viewportWidth: 10 });
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    renderer.draw(gpu.pass, item);
    renderer.draw(gpu.pass, item, 1);
    expect(gpu.pass.draw).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
    expect(supportsSceneTextureUpload(gpu.device)).toBe(true);
    expect(supportsSceneTextureUpload({ ...gpu.device, queue: { submit: vi.fn() } })).toBe(false);
  });

  it('reuses ragged glyph prefixes for count changes including empty and whitespace labels', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item } = createLabelTestItem(['A', ' \t\r\n', '🙂', 'BC D', '']);
    renderer.prepare(item, identityMat4(), frame);
    renderer.draw(gpu.pass, item);
    renderer.draw(gpu.pass, item, 10);
    const allocations = gpu.buffers.length;
    const groups = getMock(gpu.device, 'createBindGroup').mock.calls.length;
    const glyphBytes = getMock(gpu.device.queue, 'writeBuffer')
      .mock.calls.map(([, , bytes]) => bytes)
      .find(bytes => bytes.byteLength === 5 * LABEL_GLYPH_STRIDE);
    expect(glyphBytes).toBeInstanceOf(Uint8Array);
    if (!glyphBytes) throw new Error('Initial glyph upload is unavailable.');
    const glyphView = new DataView(glyphBytes.buffer, glyphBytes.byteOffset, glyphBytes.byteLength);
    expect(Array.from({ length: 5 }, (_, index) => glyphView.getUint32(index * LABEL_GLYPH_STRIDE, true))).toEqual([
      0, 2, 3, 3, 3
    ]);

    for (const [count, glyphs] of [
      [3, 2],
      [1, 1],
      [0, 0],
      [4, 5],
      [5, 5]
    ] as const) {
      labelLayers.setCount(item.layer, count);
      const next = snapshot(item);
      getMock(gpu.device.queue, 'writeBuffer').mockClear();
      gpu.pass.draw.mockClear();
      renderer.prepare(next, identityMat4(), frame);
      expect(renderer.readyFor(next)).toBe(true);
      // Count changes upload uniforms only, retaining glyph bytes and bind groups.
      expect(getMock(gpu.device.queue, 'writeBuffer')).toHaveBeenCalledOnce();
      expect(getMock(gpu.device.queue, 'writeBuffer').mock.calls[0]?.[2]).toBeInstanceOf(Float32Array);
      renderer.draw(gpu.pass, next);
      renderer.draw(gpu.pass, next, 10);
      if (glyphs === 0) expect(gpu.pass.draw).not.toHaveBeenCalled();
      else expect(gpu.pass.draw).toHaveBeenNthCalledWith(2, glyphs * 6);
    }
    expect(gpu.buffers).toHaveLength(allocations);
    expect(getMock(gpu.device, 'createBindGroup')).toHaveBeenCalledTimes(groups);
  });

  it('reuses glyph prefixes when the published active source count shrinks and grows', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['A', 'BB', 'CCC']);
    renderer.prepare(item, identityMat4(), frame);
    const glyphBuffer = getMock(gpu.device.queue, 'writeBuffer').mock.calls.find(
      ([, , bytes]) => bytes.byteLength === 6 * LABEL_GLYPH_STRIDE
    )?.[0];
    expect(glyphBuffer).toBeDefined();
    const allocations = gpu.buffers.length;
    for (const [count, glyphs] of [
      [2, 3],
      [3, 6]
    ] as const) {
      source.setCount(count);
      publishLabelLayer(item.layer, { activeCount: count, count: 0, start: 2 });
      const next = snapshot(item);
      expect(next.data.textVersion).toBe(item.data.textVersion);
      getMock(gpu.device.queue, 'writeBuffer').mockClear();
      renderer.prepare(next, identityMat4(), frame);
      renderer.draw(gpu.pass, next);
      expect(renderer.readyFor(next)).toBe(true);
      expect(gpu.pass.draw).toHaveBeenLastCalledWith(glyphs * 6);
      // Publishing a growing source can upload numeric records, but never glyphs.
      expect(getMock(gpu.device.queue, 'writeBuffer').mock.calls.some(([buffer]) => buffer === glyphBuffer)).toBe(
        false
      );
    }
    expect(gpu.buffers).toHaveLength(allocations);
  });

  it('uploads just the edited record and its glyphs in a large prepared layer', async () => {
    const gpu = createGpu();
    const requestRender = vi.fn();
    configureSceneTesting({ yieldForPreparation: async () => undefined });
    renderer = new LabelRenderer(gpu.device, { requestRender });
    const { item, source } = createLabelTestItem(Array<string>(10_000).fill('car 123'));
    renderer.prepare(item, identityMat4(), frame);
    await vi.waitFor(() => expect(requestRender).toHaveBeenCalledOnce());
    const glyphCount = 6;
    const glyphBuffer = gpu.buffers.at(-1);
    const labelBuffer = gpu.buffers[0];
    const allocations = gpu.buffers.length;
    const index = 517;
    const label = source.at(index);
    label.text = 'car 124';
    publishLabelLayer(item.layer, { start: index, count: 1 });
    const changed = snapshot(item);
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    writes.mockClear();
    renderer.prepare(changed, identityMat4(), frame);
    expect(renderer.readyFor(changed)).toBe(true);
    expect(
      writes.mock.calls
        .filter(([buffer]) => buffer === labelBuffer || buffer === glyphBuffer)
        .map(([buffer, offset, bytes]) => [buffer, offset, bytes.byteLength])
    ).toEqual([
      [labelBuffer, index * LABEL.stride, LABEL.stride],
      [glyphBuffer, index * glyphCount * LABEL_GLYPH_STRIDE, glyphCount * LABEL_GLYPH_STRIDE]
    ]);
    expect(gpu.buffers).toHaveLength(allocations);

    label.position.x = 5;
    label.color = [1, 0, 0, 1];
    publishLabelLayer(item.layer, { start: index, count: 1 });
    writes.mockClear();
    renderer.prepare(snapshot(item), identityMat4(), frame);
    expect(writes.mock.calls.some(([buffer]) => buffer === glyphBuffer)).toBe(false);
  });

  it('merges adjacent edits across publications and preserves the glyphs and record indices between edits', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['guard', 'A', 'B', 'keep', 'D', 'tail']);
    renderer.prepare(item, identityMat4(), frame);
    const glyph = gpu.buffers.at(-1);
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    const original = writes.mock.calls.find(([buffer]) => buffer === glyph)?.[2];
    expect(original).toBeInstanceOf(Uint8Array);
    if (!(original instanceof Uint8Array)) throw new Error('Initial glyph upload is unavailable.');
    const installed = original.slice();

    for (const [index, text] of [
      [1, '🙂'],
      [2, '\tB'],
      [4, 'Z']
    ] as const) {
      source.at(index).text = text;
      publishLabelLayer(item.layer, { start: index, count: 1 });
    }
    writes.mockClear();
    const latest = snapshot(item);
    renderer.prepare(latest, identityMat4(), frame);
    const patches = writes.mock.calls.filter(([buffer]) => buffer === glyph);
    expect(patches.map(([, offset, bytes]) => [offset, bytes.byteLength])).toEqual([
      [5 * LABEL_GLYPH_STRIDE, 2 * LABEL_GLYPH_STRIDE],
      [11 * LABEL_GLYPH_STRIDE, LABEL_GLYPH_STRIDE]
    ]);
    for (const [, offset, bytes] of patches)
      installed.set(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), offset);
    expect(installed).toEqual(createLabelGlyphRun(latest.data.texts, latest.data.count, getLabelFontAtlas()).bytes);
  });

  it('updates retained glyph ranges for a hidden text edit when the layer grows again', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['A', 'BB', 'C']);
    renderer.prepare(item, identityMat4(), frame);
    const glyph = gpu.buffers.at(-1);
    const writes = getMock(gpu.device.queue, 'writeBuffer');
    labelLayers.setCount(item.layer, 1);
    source.at(0).text = 'Z';
    source.at(1).text = 'XY';
    publishLabelLayer(item.layer, { count: 2, start: 0 });
    writes.mockClear();
    renderer.prepare(snapshot(item), identityMat4(), frame);
    expect(bufferUploadRanges(gpu, glyph)).toEqual([[0, LABEL_GLYPH_STRIDE]]);

    labelLayers.setCount(item.layer, 3);
    const grown = snapshot(item);
    writes.mockClear();
    renderer.prepare(grown, identityMat4(), frame);
    expect(renderer.readyFor(grown)).toBe(true);
    expect(bufferUploadRanges(gpu, glyph)).toEqual([[LABEL_GLYPH_STRIDE, 2 * LABEL_GLYPH_STRIDE]]);
    renderer.draw(gpu.pass, grown);
    expect(gpu.pass.draw).toHaveBeenCalledWith(24);
  });

  it('applies a glyph edit only when each layer sharing the source publishes it', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['A', 'B']);
    renderer.prepare(item, identityMat4(), frame);
    const firstGlyph = gpu.buffers.at(-1);
    const other = createLabelItem();
    labelLayers.setSource(other.layer, source);
    renderer.prepare(snapshot(other), identityMat4(), frame);
    const otherGlyph = gpu.buffers.at(-1);
    const otherRecords = gpu.buffers.at(-3);
    getMock(gpu.device.queue, 'writeBuffer').mockClear();

    source.at(1).text = 'C';
    publishLabelLayer(item.layer, { start: 1, count: 1 });
    renderer.prepare(snapshot(item), identityMat4(), frame);
    renderer.prepare(snapshot(other), identityMat4(), frame);
    expect(bufferUploadRanges(gpu, firstGlyph)).toEqual([[LABEL_GLYPH_STRIDE, LABEL_GLYPH_STRIDE]]);
    expect(bufferUploadRanges(gpu, otherGlyph)).toEqual([]);

    publishLabelLayer(other.layer, { start: 1, count: 1 });
    renderer.prepare(snapshot(other), identityMat4(), frame);
    expect(bufferUploadRanges(gpu, otherGlyph)).toEqual([[LABEL_GLYPH_STRIDE, LABEL_GLYPH_STRIDE]]);

    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    const replacement = new LabelBuffer({ records: [{ text: 'A', position: [10, 0, 0] }, { text: 'C' }] });
    labelLayers.setSource(other.layer, replacement);
    renderer.prepare(snapshot(other), identityMat4(), frame);
    expect(bufferUploadRanges(gpu, otherRecords)).toEqual([[0, 2 * LABEL.stride]]);
    expect(bufferUploadRanges(gpu, otherGlyph)).toEqual([]);
  });

  it('rebuilds glyph ranges after text edits and when growing beyond the new prepared prefix', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item, source } = createLabelTestItem(['A', 'B', 'CCC']);
    renderer.prepare(item, identityMat4(), frame);
    labelLayers.setCount(item.layer, 2);
    renderer.prepare(snapshot(item), identityMat4(), frame);
    source.at(0).text = 'AAAA';
    source.at(2).text = 'DDDD';
    publishLabelLayer(item.layer);
    const changed = snapshot(item);
    expect(changed.data.textVersion).toBeGreaterThan(item.data.textVersion);
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    renderer.prepare(changed, identityMat4(), frame);
    renderer.draw(gpu.pass, changed);
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(30);
    expect(glyphUploads(gpu).map(bytes => bytes.byteLength)).toContain(5 * LABEL_GLYPH_STRIDE);

    labelLayers.setCount(item.layer, 3);
    const grown = snapshot(item);
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    renderer.prepare(grown, identityMat4(), frame);
    renderer.draw(gpu.pass, grown);
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(54);
    expect(glyphUploads(gpu).map(bytes => bytes.byteLength)).toContain(9 * LABEL_GLYPH_STRIDE);
    expect(renderer.readyFor(grown)).toBe(true);
  });

  it('restores a suspended prepared prefix without rebuilding or uploading glyphs', () => {
    const gpu = createGpu();
    renderer = new LabelRenderer(gpu.device);
    const { item } = createLabelTestItem(['A', 'BB']);
    renderer.prepare(item, identityMat4(), frame);
    renderer.prepare({ ...item, data: { ...item.data, bytes: null, ready: false } }, identityMat4(), frame);
    renderer.draw(gpu.pass, item);
    expect(gpu.pass.draw).not.toHaveBeenCalled();
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    const resumed = snapshot(item);
    renderer.prepare(resumed, identityMat4(), frame);
    renderer.draw(gpu.pass, resumed);
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(18);
    expect(getMock(gpu.device.queue, 'writeBuffer')).toHaveBeenCalledOnce();
  });

  it('cancels obsolete growth when returning to a prepared prefix and retains asynchronous offsets', async () => {
    const gpu = createGpu();
    const releases: Array<() => void> = [];
    const requestRender = vi.fn();
    configureSceneTesting({ yieldForPreparation: () => new Promise<void>(resolve => releases.push(resolve)) });
    renderer = new LabelRenderer(gpu.device, { requestRender });
    const { item } = createLabelTestItem(['A', 'B'.repeat(9000)], 1);
    renderer.prepare(item, identityMat4(), frame);
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    labelLayers.setCount(item.layer, 2);
    renderer.prepare(snapshot(item), identityMat4(), frame);
    expect(releases).toHaveLength(1);
    labelLayers.setCount(item.layer, 1);
    const smaller = snapshot(item);
    renderer.prepare(smaller, identityMat4(), frame);
    expect(renderer.readyFor(smaller)).toBe(true);
    releases.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    renderer.draw(gpu.pass, smaller);
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(6);
    expect(requestRender).not.toHaveBeenCalled();
    expect(glyphUploads(gpu)).toHaveLength(0);

    const yieldForPreparation = vi.fn(async () => undefined);
    configureSceneTesting({ yieldForPreparation });
    labelLayers.setCount(item.layer, 2);
    const grown = snapshot(item);
    renderer.prepare(grown, identityMat4(), frame);
    await vi.waitFor(() => expect(requestRender).toHaveBeenCalledOnce());
    expect(renderer.readyFor(grown)).toBe(true);
    renderer.draw(gpu.pass, grown);
    expect(gpu.pass.draw).toHaveBeenLastCalledWith(54006);
    yieldForPreparation.mockClear();
    getMock(gpu.device.queue, 'writeBuffer').mockClear();
    labelLayers.setCount(item.layer, 1);
    renderer.prepare(snapshot(item), identityMat4(), frame);
    labelLayers.setCount(item.layer, 2);
    renderer.prepare(snapshot(item), identityMat4(), frame);
    expect(yieldForPreparation).not.toHaveBeenCalled();
    expect(glyphUploads(gpu)).toHaveLength(0);
  });
});

function createLabelTestItem(texts: readonly string[], count = texts.length) {
  const item = createLabelItem();
  const source = new LabelBuffer({ records: texts.map(text => ({ text })) });
  labelLayers.setSource(item.layer, source);
  labelLayers.setCount(item.layer, count);
  return { item: snapshot(item), source };
}

function snapshot(item: LabelRenderItem): LabelRenderItem {
  return { ...item, data: labelLayers.take(item.layer) };
}

function glyphUploads(gpu: ReturnType<typeof createGpu>): ArrayBufferView[] {
  return getMock(gpu.device.queue, 'writeBuffer')
    .mock.calls.map(([, , bytes]) => bytes)
    .filter(bytes => bytes instanceof Uint8Array);
}

function bufferUploadRanges(gpu: ReturnType<typeof createGpu>, target: (typeof gpu.buffers)[number] | undefined) {
  return getMock(gpu.device.queue, 'writeBuffer')
    .mock.calls.filter(([buffer]) => buffer === target)
    .map(([, offset, bytes]) => [offset, bytes.byteLength]);
}

function controlledLabelYields() {
  const yields: Array<{ resolve(): void; reject(error: unknown): void }> = [];
  configureSceneTesting({
    yieldForPreparation: () =>
      new Promise<void>((resolve, reject) => {
        yields.push({ resolve, reject });
      })
  });
  return yields;
}
