// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, elementIsStable, removeFixture, untilEvent, waitForAnimationFrames } from '@internals/testing';
import { ViewportDetailset, type ViewportDetail } from '@nvidia-elements/viewport/detailset';
import type { Viewport } from '@nvidia-elements/viewport/viewport';
import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetailset.metadata.tag, () => {
  let fixture: HTMLElement;
  let detailset: ViewportDetailset;
  let viewport: Viewport;
  let content: ViewportDetail;

  async function settle(): Promise<void> {
    await elementIsStable(viewport);
    await waitForAnimationFrames(3);
    await elementIsStable(detailset);
  }

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-viewport style="width:400px;height:300px">
        <nve-viewport-detailset style="width:200px;height:120px">
          <nve-viewport-detail><label>Note <input value="Initial" /></label></nve-viewport-detail>
          <p slot="reduced" nve-text="body">Reduced</p><svg slot="overview" width="200" height="120" aria-label="Outline" role="img"><rect width="180" height="100"></rect></svg>
        </nve-viewport-detailset>
      </nve-viewport>`);
    const board = fixture.querySelector('nve-viewport-detailset');
    const view = fixture.querySelector('nve-viewport');
    const observer = fixture.querySelector('nve-viewport-detail');
    if (!board || !view || !observer) throw new Error('Missing detailset fixture.');
    detailset = board;
    viewport = view;
    content = observer;
    await settle();
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('registers the detailset with its viewport and no unrelated accessories', () => {
    expect(customElements.get(ViewportDetailset.metadata.tag)).toBe(ViewportDetailset);
    expect(customElements.get('nve-viewport-minimap')).toBeUndefined();
    expect(detailset.thresholds).toBe('0.25 0.5');
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
    expect('presentation' in detailset).toBe(false);
    expect('bounds' in detailset).toBe(false);
  });

  it('chooses authored alternatives while retaining the original edited controls', async () => {
    const input = detailset.querySelector('input');
    const reduced = detailset.querySelector('[slot="reduced"]');
    const overview = detailset.querySelector('[slot="overview"]');
    if (!input || !reduced || !overview) throw new Error('Missing representations.');
    input.value = 'Retained edit';
    viewport.scale = 0.4;
    await settle();
    expect(reduced.checkVisibility()).toBe(true);
    expect(overview.checkVisibility()).toBe(false);
    expect(content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');
    viewport.scale = 0.15;
    await settle();
    expect(overview.checkVisibility()).toBe(true);
    expect(reduced.checkVisibility()).toBe(false);
    viewport.scale = 1;
    await settle();
    expect(content.eligible).toBe(true);
    expect(detailset.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
  });

  it('falls back toward richer content and leaves native templates inert', async () => {
    const overview = detailset.querySelector('[slot="overview"]');
    const reduced = detailset.querySelector('[slot="reduced"]');
    overview?.remove();
    const source = document.createElement('template');
    source.slot = 'overview';
    source.innerHTML = '<p>Not instantiated</p>';
    detailset.append(source);
    viewport.scale = 0.15;
    await settle();
    expect(reduced?.checkVisibility()).toBe(true);
    expect(source.content.querySelector('p')?.textContent).toBe('Not instantiated');
    reduced?.remove();
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
    expect(detailset.querySelector('input')?.checkVisibility()).toBe(true);
  });

  it('does not reinterpret authored hidden nodes as absent slots', async () => {
    const reduced = detailset.querySelector('[slot="reduced"]');
    if (!(reduced instanceof HTMLElement)) throw new Error('Missing reduced content.');
    reduced.hidden = true;
    viewport.scale = 0.4;
    await settle();
    expect(content.eligible).toBe(false);
    expect(reduced.hidden).toBe(true);
  });

  it('keeps an identical logical box across all detail and surface variants', async () => {
    detailset.style.setProperty('--border', '12px solid currentColor');
    const first = detailset.getBoundingClientRect();
    for (const container of ['inset', 'full', 'flat'] as const) {
      detailset.container = container;
      for (const scale of [0.15, 0.4, 1]) {
        viewport.scale = scale;
        await settle();
        const rect = detailset.getBoundingClientRect();
        expect(rect.width / scale).toBeCloseTo(first.width, 2);
        expect(rect.height / scale).toBeCloseTo(first.height, 2);
        const frame = detailset.shadowRoot?.querySelector('[internal-host]')?.getBoundingClientRect();
        expect(frame?.width).toBeCloseTo(rect.width, 2);
        expect(frame?.left).toBeCloseTo(rect.left, 2);
      }
      expect(detailset.getAttribute('container')).toBe(container);
    }
  });

  it('uses class thresholds and normalizes invalid values to the defaults', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.thresholds = '0.1 0.2';
    viewport.scale = 0.38;
    await settle();
    expect(content.detailLevel).toBe('full');
    detailset.thresholds = 'invalid';
    await settle();
    expect(content.detailLevel).toBe('reduced');
  });

  it('keeps dormant content cold when the camera zooms elsewhere', async () => {
    const notifications = vi.fn();
    content.addEventListener('detail-level-change', notifications);
    detailset.style.position = 'absolute';
    detailset.style.left = '20000px';
    await settle();
    expect(content.eligible).toBe(false);
    viewport.scale = 0.15;
    await settle();
    viewport.scale = 4;
    await settle();
    expect(notifications).not.toHaveBeenCalled();
    expect(content.detailLevel).toBe('full');
  });

  it('tracks authored position and camera changes through native intersection', async () => {
    detailset.style.position = 'absolute';
    detailset.style.left = '900px';
    await settle();
    expect(content.eligible).toBe(false);
    viewport.x = 900;
    await settle();
    expect(content.eligible).toBe(true);
    viewport.style.width = '100px';
    detailset.style.left = '1200px';
    await settle();
    expect(content.eligible).toBe(false);
  });

  it('reconciles the final position after an authored host transition', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '0px', transition: 'left 30ms linear' });
    await settle();
    const completed = untilEvent(detailset, 'transitionend');
    detailset.style.left = '900px';
    await completed;
    await settle();
    expect(content.eligible).toBe(false);
  });

  it('stops requesting rendering outside an ancestor viewport', async () => {
    const wrapper = document.createElement('div');
    fixture.append(wrapper);
    wrapper.append(detailset);
    await settle();
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(false);
  });

  it('retains focused presentation but does not request offscreen visual work', async () => {
    const input = detailset.querySelector('input');
    if (!input) throw new Error('Missing input.');
    input.focus();
    viewport.scale = 0.15;
    await settle();
    expect(input.checkVisibility()).toBe(true);
    expect(content.detailLevel).toBe('full');
    viewport.x = 2000;
    await settle();
    expect(content.eligible).toBe(false);
    input.blur();
    viewport.x = 0;
    await settle();
    expect(detailset.querySelector('[slot="overview"]')?.checkVisibility()).toBe(true);
  });

  it('retains the chosen fallback branch while an authored alternative arrives during editing', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.4;
    await settle();
    const input = detailset.querySelector('input');
    if (!input) throw new Error('Missing input.');
    input.focus();
    const summary = document.createElement('p');
    summary.slot = 'reduced';
    summary.textContent = 'New server-authored summary';
    detailset.append(summary);
    await settle();
    expect(content.detailLevel).toBe('reduced');
    expect(content.eligible).toBe(true);
    expect(input.checkVisibility()).toBe(true);
    expect(document.activeElement).toBe(input);
    input.blur();
    await settle();
    expect(summary.checkVisibility()).toBe(true);
    expect(content.eligible).toBe(false);
  });

  it('releases pointer continuity on cancellation and window blur', async () => {
    detailset.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, bubbles: true }));
    viewport.scale = 0.15;
    await settle();
    expect(content.eligible).toBe(true);
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 3 }));
    await settle();
    expect(content.eligible).toBe(false);
    viewport.scale = 1;
    await settle();
    detailset.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 4, bubbles: true }));
    viewport.scale = 0.15;
    await settle();
    window.dispatchEvent(new Event('blur'));
    await settle();
    expect(content.eligible).toBe(false);
  });

  it('keeps a light DOM popover branch until the popover closes', async () => {
    const popover = document.createElement('div');
    popover.popover = 'manual';
    popover.textContent = 'Artifact tools';
    detailset.append(popover);
    await settle();
    popover.showPopover();
    viewport.scale = 0.15;
    await settle();
    expect(popover.matches(':popover-open')).toBe(true);
    expect(content.eligible).toBe(true);
    popover.hidePopover();
    await settle();
    expect(content.eligible).toBe(false);
  });

  it('stops visual demand while the document is hidden', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(content.eligible).toBe(false);
  });
  it('performs no synchronous host measurement for camera pan and zoom', async () => {
    const measure = vi.spyOn(detailset, 'getBoundingClientRect');
    for (const scale of [0.15, 0.25, 0.499, 0.5, 1, 2]) {
      viewport.scale = scale;
      viewport.x = scale * 10;
      await settle();
    }
    expect(measure).not.toHaveBeenCalled();
  });

  it.each(['default', 'absolute'])(
    'keeps eligibility consistent with actual geometry after surrounding layout changes (%s positioning)',
    async position => {
      if (position === 'absolute') detailset.style.position = position;
      await settle();
      expect(content.eligible).toBe(true);
      const preceding = document.createElement('div');
      preceding.style.height = `${viewport.clientHeight + 50}px`;
      viewport.insertBefore(preceding, detailset);
      viewport.x = 1;
      await settle();
      const box = detailset.getBoundingClientRect();
      const frame = viewport.getBoundingClientRect();
      const intersects =
        box.left < frame.right && box.right > frame.left && box.top < frame.bottom && box.bottom > frame.top;
      expect(content.eligible).toBe(intersects);
    }
  );

  it.each([0.249, 0.25, 0.499, 0.5, 0.505])(
    'agrees with fresh instances at scale %s after either zoom direction and peer removal',
    async scale => {
      detailset.querySelector('[slot="reduced"]')?.remove();
      detailset.querySelector('[slot="overview"]')?.remove();
      const expected = scale < 0.25 ? 'overview' : scale < 0.5 ? 'reduced' : 'full';
      for (const previous of [0.1, 1]) {
        viewport.scale = previous;
        await settle();
        viewport.scale = scale;
        await settle();
        const peer = document.createElement('nve-viewport-detailset');
        Object.assign(peer.style, { position: 'absolute', width: '200px', height: '120px' });
        const renderer = document.createElement('nve-viewport-detail');
        peer.append(renderer);
        viewport.append(peer);
        await settle();
        await elementIsStable(peer);
        expect(renderer.eligible).toBe(true);
        expect(renderer.detailLevel).toBe(expected);
        expect(content.detailLevel).toBe(expected);
        peer.remove();
        viewport.dispatchEvent(new Event('viewportchange'));
        await settle();
        expect(content.detailLevel).toBe(expected);
      }
    }
  );

  it('updates detail during a camera animation before its target is reached', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    const changed = untilEvent(content, 'detail-level-change');
    viewport.animateTo({ scale: 0.1 }, { duration: 500 });
    await changed;
    expect(content.detailLevel).toBe('reduced');
    expect(viewport.scale).toBeGreaterThan(0.1);
  });

  it('tracks class and display changes without synchronous geometry reads', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = '.detailset-test-away { left: 900px; }';
    fixture.append(sheet);
    detailset.style.position = 'absolute';
    await settle();
    const measure = vi.spyOn(detailset, 'getBoundingClientRect');
    detailset.classList.add('detailset-test-away');
    await settle();
    expect(content.eligible).toBe(false);
    expect(measure).not.toHaveBeenCalled();
    viewport.x = 900;
    await settle();
    expect(content.eligible).toBe(true);
    detailset.style.display = 'none';
    await settle();
    expect(content.eligible).toBe(false);
    detailset.style.display = '';
    await settle();
    expect(content.eligible).toBe(true);
  });

  it('reclassifies retained content after the detailset reconnects to another viewport', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    const other = document.createElement('nve-viewport');
    Object.assign(other.style, { width: '400px', height: '300px' });
    other.scale = 0.25;
    fixture.append(other);
    await elementIsStable(other);
    detailset.remove();
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(false);
    other.append(detailset);
    await settle();
    expect(content.detailLevel).toBe('reduced');
    expect(content.eligible).toBe(true);
    viewport.scale = 0.1;
    await settle();
    expect(content.detailLevel).toBe('reduced');
    detailset.remove();
    other.scale = 0.5;
    await elementIsStable(other);
    other.append(detailset);
    await settle();
    expect(content.detailLevel).toBe('full');
  });

  it('tracks window clipping and page movement without synchronous host measurement', async () => {
    Object.assign(viewport.style, { position: 'fixed', left: '-500px', top: '0px' });
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(content.eligible).toBe(false);
    const measure = vi.spyOn(detailset, 'getBoundingClientRect');
    viewport.style.left = '0px';
    window.dispatchEvent(new Event('scroll'));
    await settle();
    expect(content.eligible).toBe(true);
    expect(measure).not.toHaveBeenCalled();
  });
  it('renders a changed detail level without synchronous host or viewport measurements', async () => {
    const peer = document.createElement('nve-viewport-detailset');
    Object.assign(peer.style, { width: '200px', height: '120px' });
    peer.append(document.createElement('nve-viewport-detail'));
    viewport.append(peer);
    await settle();
    await elementIsStable(peer);
    const viewportMeasure = vi.spyOn(viewport, 'getBoundingClientRect');
    const hostMeasure = vi.spyOn(detailset, 'getBoundingClientRect');
    const peerMeasure = vi.spyOn(peer, 'getBoundingClientRect');
    const render = vi.spyOn(detailset, 'render');
    viewport.scale = 0.4;
    await settle();
    expect(render).toHaveBeenCalledOnce();
    expect(viewportMeasure).not.toHaveBeenCalled();
    expect(hostMeasure).not.toHaveBeenCalled();
    expect(peerMeasure).not.toHaveBeenCalled();
  });

  it('uses authored thresholds on the first rendering demand', async () => {
    viewport.scale = 0.18;
    await settle();
    const peer = document.createElement('nve-viewport-detailset');
    peer.setAttribute('thresholds', '0.1 0.2');
    Object.assign(peer.style, { position: 'absolute', width: '200px', height: '120px' });
    const renderer = document.createElement('nve-viewport-detail');
    const requested: string[] = [];
    renderer.addEventListener('detail-level-change', () => requested.push(renderer.detailLevel));
    peer.append(renderer);
    viewport.append(peer);
    await settle();
    await elementIsStable(peer);
    expect(renderer.detailLevel).toBe('reduced');
    expect(requested).toEqual(['reduced']);
  });
  it('anchors its default box at the canvas origin and honors authored world coordinates', async () => {
    const frame = viewport.getBoundingClientRect();
    const original = detailset.getBoundingClientRect();
    expect(getComputedStyle(detailset).position).toBe('absolute');
    expect(original.left).toBeCloseTo(frame.left + viewport.clientLeft);
    expect(original.top).toBeCloseTo(frame.top + viewport.clientTop);
    const preceding = document.createElement('div');
    preceding.style.height = '400px';
    viewport.insertBefore(preceding, detailset);
    await settle();
    expect(detailset.getBoundingClientRect().top).toBeCloseTo(original.top);
    Object.assign(detailset.style, { left: '72px', top: '84px' });
    await settle();
    const positioned = detailset.getBoundingClientRect();
    expect(positioned.left - original.left).toBeCloseTo(72);
    expect(positioned.top - original.top).toBeCloseTo(84);
    expect(content.eligible).toBe(true);
  });

  it('does not schedule rendering for pan or zoom within the current detail band', async () => {
    const update = vi.spyOn(detailset, 'requestUpdate');
    const render = vi.spyOn(detailset, 'render');
    viewport.x = 1;
    await settle();
    viewport.scale = 1.1;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
    expect(update).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
  });

  it('retains current camera scale offscreen without scheduling rendering', async () => {
    detailset.style.left = '10000px';
    await settle();
    const update = vi.spyOn(detailset, 'requestUpdate');
    viewport.scale = 0.4;
    await settle();
    expect(update).not.toHaveBeenCalled();
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.x = 10000;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
  });

  it('keeps committed content when focus arrives before a queued representation change renders', async () => {
    const input = detailset.querySelector('input');
    if (!input) throw new Error('Missing input.');
    viewport.addEventListener('viewportchange', () => input.focus({ preventScroll: true }), { once: true });
    viewport.scale = 0.15;
    await settle();
    expect(input.checkVisibility()).toBe(true);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
    input.blur();
    await settle();
    expect(detailset.querySelector('[slot="overview"]')?.checkVisibility()).toBe(true);
  });

  it('lets Lit batch reversals without publishing a transient detail level', async () => {
    const changed = vi.fn();
    content.addEventListener('detail-level-change', changed);
    const render = vi.spyOn(detailset, 'render');
    for (const scale of [0.4, 1]) viewport.dispatchEvent(new CustomEvent('viewportchange', { detail: { scale } }));
    await settle();
    expect(render.mock.calls.length).toBeLessThanOrEqual(1);
    expect(changed).not.toHaveBeenCalled();
    expect(content.detailLevel).toBe('full');
  });

  it('tracks size changes crossing the viewing boundary without camera events', async () => {
    detailset.style.left = '-240px';
    await settle();
    expect(content.eligible).toBe(false);
    const camera = vi.fn();
    viewport.addEventListener('viewportchange', camera);
    detailset.style.width = '300px';
    await settle();
    expect(content.eligible).toBe(true);
    expect(camera).not.toHaveBeenCalled();
  });

  it.each(['width', 'height'] as const)(
    'uses native intersection semantics for zero %s and restored size',
    async dimension => {
      detailset.style[dimension] = '0px';
      await settle();
      expect(content.eligible).toBe(true);
      detailset.style[dimension] = '120px';
      await settle();
      expect(content.eligible).toBe(true);
    }
  );

  it('includes native edge contact and becomes ineligible beyond the boundary', async () => {
    detailset.style.left = '400px';
    await settle();
    expect(content.eligible).toBe(true);
    detailset.style.left = '401px';
    await settle();
    expect(content.eligible).toBe(false);
    detailset.style.left = '399px';
    await settle();
    expect(content.eligible).toBe(true);
  });

  it('follows flow layout inside a diagram without camera or host attribute changes', async () => {
    const wrapper = document.createElement('div');
    const preceding = document.createElement('div');
    Object.assign(wrapper.style, { position: 'absolute', width: '240px' });
    preceding.style.height = '10px';
    viewport.append(wrapper);
    Object.assign(detailset.style, { position: 'relative', inset: 'auto' });
    wrapper.append(preceding, detailset);
    await settle();
    expect(content.eligible).toBe(true);
    preceding.style.height = '400px';
    await settle();
    expect(content.eligible).toBe(false);
    preceding.style.height = '10px';
    await settle();
    expect(content.eligible).toBe(true);
  });

  it('finds the same-root viewport for diagram content projected through a shadow slot', async () => {
    const diagram = document.createElement('div');
    diagram.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
    viewport.append(diagram);
    diagram.append(detailset);
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.4;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
  });

  it('does not discover a viewport across a shadow host', async () => {
    const diagram = document.createElement('div');
    const root = diagram.attachShadow({ mode: 'open' });
    viewport.append(diagram);
    root.append(detailset);
    await settle();
    expect(content.eligible).toBe(false);
    viewport.scale = 0.4;
    await settle();
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(false);
  });

  it('does not follow assigned slots to a viewport in another DOM tree', async () => {
    const diagram = document.createElement('div');
    const root = diagram.attachShadow({ mode: 'open' });
    const innerViewport = document.createElement('nve-viewport');
    Object.assign(innerViewport.style, { width: '300px', height: '200px' });
    const slot = document.createElement('slot');
    slot.style.display = 'contents';
    innerViewport.append(slot);
    root.append(innerViewport);
    viewport.append(diagram);
    diagram.append(detailset);
    await elementIsStable(innerViewport);
    innerViewport.scale = 0.4;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.18;
    await settle();
    expect(content.detailLevel).toBe('overview');
  });

  it('associates a detailset and viewport within the same shadow root', async () => {
    const diagram = document.createElement('div');
    const root = diagram.attachShadow({ mode: 'open' });
    const innerViewport = document.createElement('nve-viewport');
    Object.assign(innerViewport.style, { width: '300px', height: '200px' });
    viewport.append(diagram);
    root.append(innerViewport);
    innerViewport.append(detailset);
    await elementIsStable(innerViewport);
    detailset.querySelector('[slot="reduced"]')?.remove();
    innerViewport.scale = 0.4;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
    viewport.scale = 0.9;
    await settle();
    expect(content.detailLevel).toBe('reduced');
  });

  it('lets native intersection suppress nested detailsets in inactive ancestor branches', async () => {
    const nested = document.createElement('nve-viewport-detailset');
    Object.assign(nested.style, { width: '100px', height: '60px' });
    const inner = document.createElement('nve-viewport-detail');
    inner.textContent = 'Nested content';
    nested.append(inner);
    content.append(nested);
    await settle();
    expect(inner.eligible).toBe(true);
    viewport.scale = 0.15;
    await settle();
    expect(inner.eligible).toBe(false);
    viewport.scale = 1;
    await settle();
    expect(inner.eligible).toBe(true);
    expect(inner.detailLevel).toBe('full');
  });

  it('stops camera demand when a diagram wrapper moves to the overlay slot', async () => {
    const wrapper = document.createElement('div');
    viewport.append(wrapper);
    wrapper.append(detailset);
    await settle();
    expect(content.eligible).toBe(true);
    wrapper.slot = 'overlay';
    await settle();
    expect(content.eligible).toBe(false);
    wrapper.slot = '';
    await settle();
    expect(content.eligible).toBe(true);
  });
});
