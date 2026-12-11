// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { POINT } from '@nvidia-elements/scene';
import { PointBuffer } from '@nvidia-elements/scene/points';
import { getStreamingLayerRenderData } from '../internal/layers/streaming/layer-state.js';
import { ScenePoints } from './points.js';
import './define.js';

describe(ScenePoints.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => fixture && removeFixture(fixture));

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
