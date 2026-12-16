// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Viewport } from '@nvidia-elements/viewport/viewport';

import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';
import { DetailSetViewportController } from './detailset-viewport.controller.js';

import '@nvidia-elements/viewport/viewport/define.js';

class ViewportHost extends LitElement {}
customElements.define('test-detailset-viewport', ViewportHost);

describe('detailset viewport association', () => {
  let fixture: HTMLElement;
  let host: ViewportHost;
  let viewport: Viewport;
  let controller: DetailSetViewportController;
  const changed = vi.fn();

  beforeEach(async () => {
    changed.mockClear();
    fixture = await createFixture(
      html`<nve-viewport style="width:400px;height:300px"
        ><test-detailset-viewport style="display:block;width:100px;height:100px"></test-detailset-viewport
      ></nve-viewport>`
    );
    const view = fixture.querySelector('nve-viewport');
    const element = fixture.querySelector('test-detailset-viewport');
    if (!view || !(element instanceof ViewportHost)) {
      throw new Error('Missing viewport fixture.');
    }
    viewport = view;
    host = element;
    await elementIsStable(viewport);
    controller = new DetailSetViewportController(host, { viewportChanged: changed });
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits for native intersection before reporting eligibility', async () => {
    expect(controller.isAssociated()).toBe(true);
    expect(controller.isEligible()).toBe(false);
    await expect.poll(() => controller.isEligible()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('waits for its containing viewport to render before associating', async () => {
    host.remove();
    const other = document.createElement('nve-viewport');
    Object.assign(other.style, { width: '400px', height: '300px' });
    other.scale = 0.4;
    other.append(host);

    fixture.append(other);

    expect(other.hasUpdated).toBe(false);
    expect(controller.isAssociated()).toBe(false);

    await elementIsStable(other);
    await expect.poll(() => controller.isEligible()).toBe(true);

    expect(controller.isAssociated()).toBe(true);
    expect(controller.scale).toBe(0.4);
  });

  it('discovers an initially unassigned host when it enters the canvas slot', async () => {
    host.remove();
    host.slot = 'unknown';
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    viewport.append(host);
    await waitForAnimationFrames(3);

    expect(controller.isAssociated()).toBe(false);
    expect(controller.isEligible()).toBe(false);

    host.slot = '';
    await expect.poll(() => controller.isEligible()).toBe(true);

    expect(controller.scale).toBe(0.4);
  });

  it('releases and restores association when its diagram wrapper changes viewport slots', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);
    const wrapper = document.createElement('div');
    viewport.append(wrapper);
    wrapper.append(host);
    await expect.poll(() => controller.isEligible()).toBe(true);

    wrapper.slot = 'overlay';
    await expect.poll(() => controller.isAssociated()).toBe(false);

    expect(controller.isEligible()).toBe(false);

    wrapper.slot = '';
    await expect.poll(() => controller.isEligible()).toBe(true);

    expect(controller.isAssociated()).toBe(true);
  });

  it('restores canvas association after its wrapper passes through unassigned and overlay slots', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);
    const wrapper = document.createElement('div');
    viewport.append(wrapper);
    wrapper.append(host);
    await expect.poll(() => controller.isEligible()).toBe(true);

    wrapper.slot = 'unknown';
    await expect.poll(() => controller.isAssociated()).toBe(false);

    wrapper.slot = 'overlay';
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);

    expect(controller.isAssociated()).toBe(false);
    expect(controller.isEligible()).toBe(false);

    wrapper.slot = '';
    await expect.poll(() => controller.isEligible()).toBe(true);

    expect(controller.scale).toBe(0.4);
  });

  it('keeps one native observer through repeated readiness and camera updates', async () => {
    host.remove();
    const observe = vi.spyOn(IntersectionObserver.prototype, 'observe');
    const disconnect = vi.spyOn(IntersectionObserver.prototype, 'disconnect');

    viewport.append(host);
    await expect.poll(() => controller.isEligible()).toBe(true);
    changed.mockClear();

    viewport.dispatchEvent(new Event('viewport-ready'));
    viewport.dispatchEvent(new Event('viewport-ready'));
    viewport.x = 1;
    viewport.scale = 0.9;
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);

    expect(observe).toHaveBeenCalledOnce();
    expect(observe).toHaveBeenCalledWith(host);
    expect(disconnect).not.toHaveBeenCalled();
    expect(controller.scale).toBe(0.9);
    expect(changed).toHaveBeenCalledOnce();
  });

  it('notifies for intersection and eligible scale changes', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);

    changed.mockClear();
    const measure = vi.spyOn(host, 'getBoundingClientRect');
    viewport.x = 1;
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);

    expect(changed).not.toHaveBeenCalled();

    viewport.scale = 0.9;
    await elementIsStable(viewport);

    expect(controller.scale).toBe(0.9);
    expect(changed).toHaveBeenCalledOnce();

    changed.mockClear();
    viewport.x = 900;
    await elementIsStable(viewport);

    await expect.poll(() => controller.isEligible()).toBe(false);
    expect(controller.isAssociated()).toBe(true);
    expect(changed).toHaveBeenCalledOnce();

    changed.mockClear();
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);

    expect(controller.scale).toBe(0.4);
    expect(changed).not.toHaveBeenCalled();

    viewport.x = 0;
    await elementIsStable(viewport);

    await expect.poll(() => controller.isEligible()).toBe(true);
    expect(controller.scale).toBe(0.4);
    expect(changed).toHaveBeenCalledOnce();
    expect(measure).not.toHaveBeenCalled();
  });

  it('records delivered camera scale and ignores descendant camera notifications', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);

    changed.mockClear();
    viewport.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 0.4 } }));

    expect(controller.scale).toBe(0.4);
    expect(changed).toHaveBeenCalledOnce();

    changed.mockClear();
    host.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 4 }, bubbles: true }));

    expect(controller.scale).toBe(0.4);
    expect(changed).not.toHaveBeenCalled();
  });

  it('releases its observer and camera and document listeners when the host disconnects', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);

    const disconnect = vi.spyOn(IntersectionObserver.prototype, 'disconnect');
    changed.mockClear();
    host.remove();

    expect(disconnect).toHaveBeenCalledOnce();

    viewport.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 0.4 } }));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitForAnimationFrames(3);

    expect(changed).not.toHaveBeenCalled();
    expect(controller.isEligible()).toBe(false);

    viewport.append(host);

    expect(controller.isEligible()).toBe(false);
    await expect.poll(() => controller.isEligible()).toBe(true);
  });

  it('releases the original document listener when the host is adopted into another document', async () => {
    await expect.poll(() => controller.isEligible()).toBe(true);

    const otherDocument = document.implementation.createHTMLDocument();
    changed.mockClear();

    otherDocument.adoptNode(host);

    expect(host.ownerDocument).toBe(otherDocument);
    expect(controller.isEligible()).toBe(false);

    document.dispatchEvent(new Event('visibilitychange'));

    expect(changed).not.toHaveBeenCalled();
  });

  it('ignores an old observer delivery after reconnecting', async () => {
    host.remove();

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
    viewport.append(host);

    await expect.poll(() => controller.isEligible()).toBe(true);

    const oldDelivery = replay[0];
    if (!oldDelivery) {
      throw new Error('Missing native intersection delivery.');
    }
    host.remove();
    viewport.append(host);
    changed.mockClear();
    oldDelivery();

    expect(controller.isEligible()).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    await expect.poll(() => controller.isEligible()).toBe(true);
  });
});
