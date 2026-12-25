// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { readLineVertex } from '../../test/records.js';
import { takeStreamingLayerRenderData } from '../internal/layers/streaming/layer-state.js';
import './define.js';
import { SceneAxes } from './axes.js';

describe(SceneAxes.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => fixture && removeFixture(fixture));

  it('defines a six-vertex, non-pickable segmented reference layer', async () => {
    fixture = await createFixture(html`<nve-scene-axes></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    await elementIsStable(axes);

    expect(customElements.get(SceneAxes.metadata.tag)).toBe(SceneAxes);
    expect(takeStreamingLayerRenderData(axes)).toMatchObject({
      count: 6,
      kind: 'line',
      pickable: false,
      ready: true,
      topology: 'segments',
      widthUnit: 'pixel'
    });
  });

  it('normalizes numeric attributes and regenerates vertices without reflecting property changes', async () => {
    fixture = await createFixture(html`<nve-scene-axes length="2.5" width="4"></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    await elementIsStable(axes);

    expect(axes).toMatchObject({ length: 2.5, width: 4 });
    axes.length = 3;
    axes.width = 5;
    await elementIsStable(axes);
    expect(axes.getAttribute('length')).toBe('2.5');
    expect(axes.getAttribute('width')).toBe('4');
    expect(readLineVertex(required(takeStreamingLayerRenderData(axes).bytes, 'Expected bytes.'), 1).position).toEqual([
      3, 0, 0
    ]);

    axes.setAttribute('length', 'not-a-number');
    axes.setAttribute('width', '-1');
    await elementIsStable(axes);
    expect(axes).toMatchObject({ length: 1, width: 2 });
    expect(axes.getAttribute('length')).toBe('not-a-number');
    expect(axes.getAttribute('width')).toBe('-1');
    expect(readLineVertex(required(takeStreamingLayerRenderData(axes).bytes, 'Expected bytes.'), 1).position).toEqual([
      1, 0, 0
    ]);
  });

  it('normalizes direction attributes and regenerates signed axis vertices without reflection', async () => {
    fixture = await createFixture(html`<nve-scene-axes direction="bidirectional" length="2"></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    await elementIsStable(axes);

    expect(axes.direction).toBe('bidirectional');
    expect(axes.getAttribute('direction')).toBe('bidirectional');
    expect(readLineVertex(required(takeStreamingLayerRenderData(axes).bytes, 'Expected bytes.'), 0).position).toEqual([
      -2, 0, 0
    ]);
    expect(readLineVertex(required(takeStreamingLayerRenderData(axes).bytes, 'Expected bytes.'), 5).position).toEqual([
      0, 0, 2
    ]);

    axes.direction = 'positive';
    await elementIsStable(axes);
    expect(axes.getAttribute('direction')).toBe('bidirectional');
    expect(readLineVertex(required(takeStreamingLayerRenderData(axes).bytes, 'Expected bytes.'), 0).position).toEqual([
      0, 0, 0
    ]);

    axes.setAttribute('direction', 'unsupported');
    await elementIsStable(axes);
    expect(axes.direction).toBe('positive');
    expect(axes.getAttribute('direction')).toBe('unsupported');
  });

  it('leaves malformed attributes authored when the matching default is already settled', async () => {
    fixture = await createFixture(html`<nve-scene-axes></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    await elementIsStable(axes);

    axes.setAttribute('length', 'not-a-number');
    axes.setAttribute('width', '0');
    axes.setAttribute('direction', 'unsupported');
    await elementIsStable(axes);

    expect(axes).toMatchObject({ length: 1, width: 2 });
    expect(axes.getAttribute('length')).toBe('not-a-number');
    expect(axes.getAttribute('width')).toBe('0');
    expect(axes.getAttribute('direction')).toBe('unsupported');
  });

  it('renders axes independently of light DOM children', async () => {
    fixture = await createFixture(html`<nve-scene-axes></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    const child = document.createElement('span');
    axes.append(child);
    await elementIsStable(axes);
    expect(child.assignedSlot).toBeNull();
    expect(takeStreamingLayerRenderData(axes)).toMatchObject({ count: 6, ready: true });
  });

  it('is hidden by the standard hidden state', async () => {
    fixture = await createFixture(html`<nve-scene-axes hidden></nve-scene-axes>`);
    const axes = fixture.querySelector<SceneAxes>(SceneAxes.metadata.tag);
    if (!axes) throw new Error('Expected axes layer.');
    await elementIsStable(axes);
    expect(getComputedStyle(axes).display).toBe('none');
  });
});
