// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Viewport as ViewportElement } from '@nvidia-elements/viewport/viewport';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
// eslint-disable-next-line no-restricted-imports -- Verify the emitted bundle rather than the source entrypoint.
import { Viewport, ViewportGridlines, ViewportMinimap, ViewportZoomRange } from '../dist/bundles/index.js';

describe('cdn bundle', () => {
  let fixture: HTMLElement;
  let element: ViewportElement;

  beforeEach(async () => {
    fixture = await createFixture(html`<nve-viewport style="width: 400px; height: 300px"></nve-viewport>`);
    const viewport = fixture.querySelector<ViewportElement>('nve-viewport');
    if (!viewport) throw new Error('Viewport fixture is missing.');
    element = viewport;
    await elementIsStable(element);
  });

  afterEach(() => removeFixture(fixture));

  it('registers and exports all viewport components', () => {
    for (const component of [Viewport, ViewportGridlines, ViewportMinimap, ViewportZoomRange]) {
      expect(customElements.get(component.metadata.tag)).toBe(component);
    }
  });

  it('renders and transforms content using the standalone bundle', async () => {
    element.x = 20;
    element.y = 10;
    element.scale = 2;
    await elementIsStable(element);

    expect(element.getTransform()).toEqual({ x: 20, y: 10, scale: 2 });
    expect(element.getVisibleRect()).toEqual({ x: 20, y: 10, width: 200, height: 150 });
    expect(element.toViewportCoords(30, 15)).toEqual({ x: 20, y: 10 });
    const plane = element.shadowRoot?.querySelector('.plane');
    if (!plane) throw new Error('Viewport plane is missing.');
    expect(globalThis.getComputedStyle(plane).transform).toBe('matrix(2, 0, 0, 2, -40, -20)');
  });
});
