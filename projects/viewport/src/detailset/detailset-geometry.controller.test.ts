// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';
import type { Viewport } from '@nvidia-elements/viewport/viewport';
import { DetailsetGeometryController } from './detailset-geometry.controller.js';
import '@nvidia-elements/viewport/viewport/define.js';

class GeometryHost extends LitElement {}
customElements.define('test-detailset-geometry', GeometryHost);

describe('detailset local geometry', () => {
  let fixture: HTMLElement;
  let host: GeometryHost;
  let viewport: Viewport;
  let geometry: DetailsetGeometryController;
  const changed = vi.fn();

  beforeEach(async () => {
    changed.mockClear();
    fixture = await createFixture(
      html`<nve-viewport style="width:400px;height:300px"><test-detailset-geometry style="display:block;width:100px;height:100px"></test-detailset-geometry></nve-viewport>`
    );
    const view = fixture.querySelector('nve-viewport');
    const element = fixture.querySelector('test-detailset-geometry');
    if (!view || !(element instanceof GeometryHost)) throw new Error('Missing geometry fixture.');
    viewport = view;
    host = element;
    await elementIsStable(viewport);
    geometry = new DetailsetGeometryController(host, changed);
  });

  afterEach(() => {
    geometry.disconnect();
    removeFixture(fixture);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits for native intersection before reporting relevance', async () => {
    geometry.connect(viewport);
    expect(geometry.relevant()).toBe(false);
    await expect.poll(() => geometry.relevant()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('leaves pan to native observation and notifies only changed intersection or scale', async () => {
    geometry.connect(viewport);
    await expect.poll(() => geometry.relevant()).toBe(true);
    changed.mockClear();
    const measure = vi.spyOn(host, 'getBoundingClientRect');
    viewport.x = 1;
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);
    expect(changed).not.toHaveBeenCalled();
    viewport.scale = 0.9;
    await elementIsStable(viewport);
    expect(geometry.scale).toBe(0.9);
    expect(changed).toHaveBeenCalledOnce();
    changed.mockClear();
    viewport.x = 900;
    await elementIsStable(viewport);
    await expect.poll(() => geometry.relevant()).toBe(false);
    expect(changed).toHaveBeenCalledOnce();
    expect(measure).not.toHaveBeenCalled();
  });

  it('records delivered camera scale and ignores descendant camera notifications', async () => {
    geometry.connect(viewport);
    await expect.poll(() => geometry.relevant()).toBe(true);
    changed.mockClear();
    viewport.dispatchEvent(new CustomEvent('viewportchange', { detail: { scale: 0.4 } }));
    expect(geometry.scale).toBe(0.4);
    expect(changed).toHaveBeenCalledOnce();
    changed.mockClear();
    host.dispatchEvent(new CustomEvent('viewportchange', { detail: { scale: 4 }, bubbles: true }));
    expect(geometry.scale).toBe(0.4);
    expect(changed).not.toHaveBeenCalled();
  });

  it('releases its observer and camera and document listeners when the host disconnects', async () => {
    geometry.connect(viewport);
    await expect.poll(() => geometry.relevant()).toBe(true);
    const disconnect = vi.spyOn(IntersectionObserver.prototype, 'disconnect');
    changed.mockClear();
    host.remove();
    expect(disconnect).toHaveBeenCalledOnce();
    viewport.dispatchEvent(new CustomEvent('viewportchange', { detail: { scale: 0.4 } }));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitForAnimationFrames(3);
    expect(changed).not.toHaveBeenCalled();
    expect(geometry.relevant()).toBe(false);
    viewport.append(host);
    geometry.connect(viewport);
    expect(geometry.relevant()).toBe(false);
    await expect.poll(() => geometry.relevant()).toBe(true);
  });

  it('ignores an old observer delivery after reconnecting', async () => {
    const NativeObserver = IntersectionObserver;
    const replay: (() => void)[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class extends NativeObserver {
        constructor(callback: IntersectionObserverCallback) {
          super((entries, observer) => {
            replay.push(() => callback(entries, observer));
            callback(entries, observer);
          });
        }
      }
    );
    geometry.connect(viewport);
    await expect.poll(() => geometry.relevant()).toBe(true);
    const oldDelivery = replay[0];
    if (!oldDelivery) throw new Error('Missing native intersection delivery.');
    geometry.disconnect();
    geometry.connect(viewport);
    changed.mockClear();
    oldDelivery();
    expect(geometry.relevant()).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    await expect.poll(() => geometry.relevant()).toBe(true);
  });
});
