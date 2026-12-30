// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { resolveSceneFeatureId, takeSceneFeatureIdSnapshot } from '../../interaction/feature-ids.js';
import { LABEL } from '../../records/layouts/built-ins.js';
import { LabelBuffer } from './buffer.js';
import { publishLabelLayer, registerLabelLayer, labelLayers } from './layer-state.js';

describe('label layer state', () => {
  it('publishes numeric and text changes through independent versions', () => {
    const layer = document.createElement('nve-scene-labels');
    const labels = new LabelBuffer({ capacity: 2 });
    const first = labels.add({ position: [0, 0, 0], text: 'first' });
    registerLabelLayer(layer);
    labelLayers.setSource(layer, labels);

    const initial = labelLayers.take(layer);
    expect(initial).toMatchObject({ count: 1, hasVisibleText: true, pickable: true, transparent: true });
    expect(initial.uploadRanges).toEqual([{ offset: 0, size: LABEL.stride * 2 }]);

    first.position.x = 4;
    publishLabelLayer(layer, { count: 1, start: 0 });
    const numeric = labelLayers.take(layer);
    expect(numeric.textVersion).toBe(initial.textVersion);
    expect(numeric.uploadRanges).toEqual([{ offset: 0, size: LABEL.stride }]);

    first.text = 'updated';
    publishLabelLayer(layer, { count: 1, start: 0 });
    const text = labelLayers.take(layer);
    expect(text.textVersion).toBe(initial.textVersion + 1);
    expect(text.texts[0]).toBe('updated');
  });

  it('skips transparent and picking passes when the active labels contain only whitespace', () => {
    const layer = document.createElement('nve-scene-labels');
    const labels = new LabelBuffer({ capacity: 2 });
    labels.add({ text: ' \t\n' });
    labels.add({ text: 'visible' });
    registerLabelLayer(layer);
    labelLayers.setSource(layer, labels);

    const visible = labelLayers.take(layer);
    expect(visible).toMatchObject({ count: 2, hasVisibleText: true, pickable: true, transparent: true });

    labels.setCount(1);
    publishLabelLayer(layer, { activeCount: 1, count: 0, start: 1 });
    expect(labelLayers.take(layer)).toMatchObject({
      count: 1,
      hasVisibleText: false,
      pickable: false,
      transparent: false
    });
  });

  it('publishes edited and newly active texts together after numeric validation', () => {
    const layer = document.createElement('nve-scene-labels');
    const source = new LabelBuffer({ capacity: 3, records: [{ text: 'first' }, { text: 'second' }] });
    registerLabelLayer(layer);
    labelLayers.setSource(layer, source);
    const initial = labelLayers.take(layer);

    source.at(0).text = 'updated';
    source.at(1).text = 'held back';
    source.add({ text: 'new' });
    const { buffer, byteOffset, byteLength } = source.mutableBytes;
    const bytes = new DataView(buffer, byteOffset, byteLength);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      bytes.setFloat32(2 * LABEL.stride, NaN, true);
      publishLabelLayer(layer, { start: 0, count: 1 });
      expect(labelLayers.read(layer)).toMatchObject({
        ready: false,
        textVersion: initial.textVersion,
        texts: ['first', 'second', '']
      });

      bytes.setFloat32(2 * LABEL.stride, 0, true);
      publishLabelLayer(layer, { start: 0, count: 1 });
      expect(labelLayers.take(layer)).toMatchObject({
        count: 3,
        ready: true,
        textVersion: initial.textVersion + 1,
        texts: ['updated', 'second', 'new']
      });
    } finally {
      errors.mockRestore();
    }
  });

  it('publishes identity edits without queuing label uploads', () => {
    const layer = document.createElement('nve-scene-labels');
    const labels = new LabelBuffer({ capacity: 1 });
    const label = labels.add({ featureId: 1842, text: 'Pump' });
    registerLabelLayer(layer);
    labelLayers.setSource(layer, labels);
    labelLayers.take(layer);

    label.featureId = 2710;
    publishLabelLayer(layer);

    expect(labelLayers.take(layer).uploadRanges).toEqual([]);
    expect(resolveSceneFeatureId(takeSceneFeatureIdSnapshot(labels, 1), 0)).toBe(2710);
  });
});
