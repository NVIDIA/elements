// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { ViewportDetailSet } from '@nvidia-elements/viewport/detailset';
import type { ViewportDetail } from '@nvidia-elements/viewport/detailset';
import type { Viewport } from '@nvidia-elements/viewport/viewport';

import { createFixture, elementIsStable, removeFixture, untilEvent, waitForAnimationFrames } from '@internals/testing';

import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetailSet.metadata.tag, () => {
  let fixture: HTMLElement;
  let detailset: ViewportDetailSet;
  let viewport: Viewport;
  let content: ViewportDetail;

  beforeEach(async () => {
    fixture = await createFixture(
      html` <nve-viewport style="width:400px;height:300px">
        <nve-viewport-detailset style="width:200px;height:120px">
          <nve-viewport-detail
            ><label>Note <input value="Initial" /></label
          ></nve-viewport-detail>

          <p slot="reduced" nve-text="body">Reduced</p>

          <svg slot="overview" width="200" height="120" aria-label="Outline" role="img">
            <rect width="180" height="100"></rect>
          </svg>
        </nve-viewport-detailset>
      </nve-viewport>`
    );
    const element = fixture.querySelector('nve-viewport-detailset');
    const view = fixture.querySelector('nve-viewport');
    const detail = fixture.querySelector('nve-viewport-detail');
    if (!element || !view || !detail) {
      throw new Error('Missing detailset fixture.');
    }
    detailset = element;
    viewport = view;
    content = detail;

    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    await elementIsStable(content);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('registers the element with its default thresholds and presentation', () => {
    expect(customElements.get(ViewportDetailSet.metadata.tag)).toBe(ViewportDetailSet);
    expect(detailset.overviewThreshold).toBe(0.25);
    expect(detailset.reducedThreshold).toBe(0.5);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
  });

  it('uses the default reduced threshold when only the overview threshold is authored', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.setAttribute('overview-threshold', '0.1');
    viewport.scale = 0.18;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(detailset.overviewThreshold).toBe(0.1);
    expect(detailset.reducedThreshold).toBe(0.5);
    expect(content.detailLevel).toBe('reduced');
  });

  it('uses the default overview threshold when only the reduced threshold is authored', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.setAttribute('reduced-threshold', '0.8');
    viewport.scale = 0.6;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(detailset.overviewThreshold).toBe(0.25);
    expect(detailset.reducedThreshold).toBe(0.8);
    expect(content.detailLevel).toBe('reduced');
  });

  it('restores the default overview threshold when its attribute is removed', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.setAttribute('overview-threshold', '0.1');
    detailset.setAttribute('reduced-threshold', '0.8');
    viewport.scale = 0.6;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');

    detailset.removeAttribute('overview-threshold');
    await elementIsStable(detailset);

    expect(detailset.overviewThreshold).toBe(0.25);
    expect(detailset.reducedThreshold).toBe(0.8);
    expect(content.detailLevel).toBe('reduced');
  });

  it('restores the default reduced threshold when its attribute is removed', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.setAttribute('overview-threshold', '0.1');
    detailset.setAttribute('reduced-threshold', '0.8');
    viewport.scale = 0.18;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');

    detailset.removeAttribute('reduced-threshold');
    await elementIsStable(detailset);

    expect(detailset.overviewThreshold).toBe(0.1);
    expect(detailset.reducedThreshold).toBe(0.5);
    expect(content.detailLevel).toBe('reduced');
  });

  it('keeps authored threshold values when both properties change in one update', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.overviewThreshold = 0.8;
    detailset.reducedThreshold = 1;
    viewport.scale = 0.7;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(detailset.overviewThreshold).toBe(0.8);
    expect(detailset.reducedThreshold).toBe(1);
    expect(content.detailLevel).toBe('overview');

    viewport.scale = 0.9;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');
  });

  it('uses default effective thresholds when an authored number is invalid', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.setAttribute('overview-threshold', 'invalid');
    viewport.scale = 0.18;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('overview');
  });

  it('derives the same detail level when approaching a threshold from either direction', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    viewport.scale = 0.25;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');

    viewport.scale = 0.1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('overview');

    viewport.scale = 0.25;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');
  });

  it('initializes a new detailset from the current camera scale', async () => {
    viewport.scale = 0.25;
    await elementIsStable(viewport);
    const peer = document.createElement('nve-viewport-detailset');
    Object.assign(peer.style, { width: '200px', height: '120px' });
    const renderer = document.createElement('nve-viewport-detail');
    peer.append(renderer);
    viewport.append(peer);
    await elementIsStable(peer);

    await expect.poll(() => renderer.eligible).toBe(true);
    expect(renderer.detailLevel).toBe('reduced');
  });

  it('uses authored thresholds on the first rendering demand', async () => {
    viewport.scale = 0.18;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const peer = document.createElement('nve-viewport-detailset');
    peer.setAttribute('overview-threshold', '0.1');
    peer.setAttribute('reduced-threshold', '0.2');
    Object.assign(peer.style, { position: 'absolute', width: '200px', height: '120px' });
    const renderer = document.createElement('nve-viewport-detail');
    const requested: string[] = [];
    renderer.addEventListener('detail-level-change', () => {
      requested.push(renderer.detailLevel);
    });
    peer.append(renderer);
    viewport.append(peer);
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(peer);

    await expect.poll(() => renderer.eligible).toBe(true);
    await elementIsStable(renderer);

    expect(renderer.detailLevel).toBe('reduced');
    expect(requested).toEqual(['reduced']);
  });

  it('lets Lit batch reversals without publishing a transient detail level', async () => {
    const changed = vi.fn();
    content.addEventListener('detail-level-change', changed);
    const render = vi.spyOn(detailset, 'render');
    viewport.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 0.4 } }));
    viewport.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 1 } }));
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await elementIsStable(content);

    expect(render.mock.calls.length).toBeLessThanOrEqual(1);
    expect(changed).not.toHaveBeenCalled();
    expect(content.detailLevel).toBe('full');
  });

  it('selects camera-driven alternatives even while an input is focused', async () => {
    const input = detailset.querySelector('input');
    const reduced = detailset.querySelector('[slot="reduced"]');
    const overview = detailset.querySelector('[slot="overview"]');
    const primary = detailset.shadowRoot?.querySelector<HTMLElement>('.representation');
    assert.isNotNull(input);
    assert.isNotNull(reduced);
    assert.isNotNull(overview);
    assert.exists(primary);

    const before = document.createElement('button');
    before.textContent = 'Before viewport';
    const after = document.createElement('button');
    after.textContent = 'After viewport';
    fixture.prepend(before);
    fixture.append(after);
    input.value = 'Retained edit';
    input.focus();
    expect(document.activeElement).toBe(input);

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(reduced.checkVisibility()).toBe(true);
    expect(overview.checkVisibility()).toBe(false);
    expect(primary.inert).toBe(true);
    expect(input.checkVisibility()).toBe(false);
    await expect.poll(() => content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');

    before.focus();
    await userEvent.keyboard('{Tab}');

    expect(document.activeElement).toBe(after);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(overview.checkVisibility()).toBe(true);
    expect(reduced.checkVisibility()).toBe(false);

    viewport.scale = 1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(detailset.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
  });

  it('updates the requested detail level while focused content uses only the primary slot', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    await elementIsStable(detailset);
    const input = content.querySelector('input');
    assert.isNotNull(input);
    input.value = 'Retained edit';
    input.focus();
    const changed = untilEvent(content, 'detail-level-change');

    viewport.scale = 0.4;
    await changed;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');
    expect(content.eligible).toBe(true);
    expect(content.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
    expect(document.activeElement).toBe(input);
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
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(reduced?.checkVisibility()).toBe(true);
    expect(source.content.querySelector('p')?.textContent).toBe('Not instantiated');
    reduced?.remove();
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
    expect(detailset.querySelector('input')?.checkVisibility()).toBe(true);
  });

  it('selects existing overview content when thresholds change', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    await elementIsStable(detailset);
    const overview = detailset.querySelector('[slot="overview"]');
    assert.isNotNull(overview);

    detailset.overviewThreshold = 2;
    detailset.reducedThreshold = 3;
    await elementIsStable(detailset);

    expect(overview.checkVisibility()).toBe(true);
    expect(content.eligible).toBe(false);
  });

  it('keeps primary content eligible when a threshold change coincides with removing its alternative', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    await elementIsStable(detailset);
    const overview = detailset.querySelector('[slot="overview"]');
    assert.isNotNull(overview);
    const eligibility = vi.fn();
    content.addEventListener('eligibility-change', eligibility);

    detailset.overviewThreshold = 2;
    detailset.reducedThreshold = 3;
    overview.remove();
    await elementIsStable(detailset);
    await elementIsStable(content);

    expect(detailset.querySelector('input')?.checkVisibility()).toBe(true);
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
    expect(eligibility).not.toHaveBeenCalled();
  });

  it('selects a newly available alternative while preserving an edited control', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const input = detailset.querySelector('input');
    const primary = detailset.shadowRoot?.querySelector<HTMLElement>('.representation');
    assert.isNotNull(input);
    assert.exists(primary);
    input.value = 'Retained edit';
    input.focus();
    expect(document.activeElement).toBe(input);
    const summary = document.createElement('p');
    summary.slot = 'reduced';
    summary.textContent = 'New server-authored summary';

    detailset.append(summary);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
    expect(content.detailLevel).toBe('reduced');
    expect(summary.checkVisibility()).toBe(true);
    expect(primary.inert).toBe(true);
    expect(detailset.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
  });

  it('restores primary fallback when reduced content is removed without a viewport association', async () => {
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const reduced = detailset.querySelector('[slot="reduced"]');
    if (!reduced) {
      throw new Error('Missing reduced content.');
    }
    expect(reduced.checkVisibility()).toBe(true);

    detailset.slot = 'overlay';
    await expect.poll(() => content.eligible).toBe(false);
    reduced.remove();
    await elementIsStable(detailset);

    await expect.poll(() => content.querySelector('input')?.checkVisibility()).toBe(true);
    expect(content.eligible).toBe(false);
    expect(detailset.shadowRoot?.querySelector('.representation')?.hasAttribute('inert')).toBe(false);
  });

  it('does not reinterpret authored hidden nodes as absent slots', async () => {
    const reduced = detailset.querySelector('[slot="reduced"]');
    if (!(reduced instanceof HTMLElement)) {
      throw new Error('Missing reduced content.');
    }
    reduced.hidden = true;
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
    expect(reduced.hidden).toBe(true);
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
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(detailset.getBoundingClientRect().top).toBeCloseTo(original.top);

    Object.assign(detailset.style, { left: '72px', top: '84px' });
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const positioned = detailset.getBoundingClientRect();

    expect(positioned.left - original.left).toBeCloseTo(72);
    expect(positioned.top - original.top).toBeCloseTo(84);
    await expect.poll(() => content.eligible).toBe(true);
  });

  it('keeps its logical box when the detail level changes', async () => {
    const original = detailset.getBoundingClientRect();
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const reduced = detailset.getBoundingClientRect();

    expect(reduced.width / viewport.scale).toBeCloseTo(original.width, 2);
    expect(reduced.height / viewport.scale).toBeCloseTo(original.height, 2);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const overview = detailset.getBoundingClientRect();

    expect(overview.width / viewport.scale).toBeCloseTo(original.width, 2);
    expect(overview.height / viewport.scale).toBeCloseTo(original.height, 2);
  });

  it('keeps the inset surface within its authored box', async () => {
    detailset.style.setProperty('--border', '12px solid currentColor');
    const original = detailset.getBoundingClientRect();
    detailset.container = 'inset';
    await elementIsStable(detailset);
    const rect = detailset.getBoundingClientRect();
    const frame = detailset.shadowRoot?.querySelector('[internal-host]')?.getBoundingClientRect();

    expect(rect.width).toBeCloseTo(original.width, 2);
    expect(rect.height).toBeCloseTo(original.height, 2);
    expect(frame?.width).toBeCloseTo(rect.width, 2);
    expect(frame?.left).toBeCloseTo(rect.left, 2);
    expect(detailset.getAttribute('container')).toBe('inset');
  });

  it('keeps the full surface within its authored box', async () => {
    detailset.style.setProperty('--border', '12px solid currentColor');
    const original = detailset.getBoundingClientRect();
    detailset.container = 'full';
    await elementIsStable(detailset);
    const rect = detailset.getBoundingClientRect();
    const frame = detailset.shadowRoot?.querySelector('[internal-host]')?.getBoundingClientRect();

    expect(rect.width).toBeCloseTo(original.width, 2);
    expect(rect.height).toBeCloseTo(original.height, 2);
    expect(frame?.width).toBeCloseTo(rect.width, 2);
    expect(frame?.left).toBeCloseTo(rect.left, 2);
    expect(detailset.getAttribute('container')).toBe('full');
  });

  it('keeps the flat surface within its authored box', async () => {
    detailset.style.setProperty('--border', '12px solid currentColor');
    const original = detailset.getBoundingClientRect();
    detailset.container = 'flat';
    await elementIsStable(detailset);
    const rect = detailset.getBoundingClientRect();
    const frame = detailset.shadowRoot?.querySelector('[internal-host]')?.getBoundingClientRect();

    expect(rect.width).toBeCloseTo(original.width, 2);
    expect(rect.height).toBeCloseTo(original.height, 2);
    expect(frame?.width).toBeCloseTo(rect.width, 2);
    expect(frame?.left).toBeCloseTo(rect.left, 2);
    expect(detailset.getAttribute('container')).toBe('flat');
  });

  it('keeps default content visible before a viewport association exists', async () => {
    const standalone = document.createElement('nve-viewport-detailset');
    Object.assign(standalone.style, { width: '200px', height: '120px' });
    const full = document.createElement('p');
    full.textContent = 'Full content';
    const overview = document.createElement('p');
    overview.slot = 'overview';
    overview.textContent = 'Overview';
    standalone.append(full, overview);

    fixture.append(standalone);
    await elementIsStable(standalone);

    expect(full.checkVisibility()).toBe(true);
    expect(overview.checkVisibility()).toBe(false);
  });

  it('stops requesting rendering outside an ancestor viewport', async () => {
    const wrapper = document.createElement('div');
    fixture.append(wrapper);
    wrapper.append(detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(false);
  });

  it('reclassifies retained content after the detailset reconnects to another viewport', async () => {
    detailset.querySelector('[slot="reduced"]')?.remove();
    detailset.querySelector('[slot="overview"]')?.remove();
    const other = document.createElement('nve-viewport');
    Object.assign(other.style, { width: '400px', height: '300px' });
    other.scale = 0.25;
    fixture.append(other);
    await elementIsStable(other);
    viewport.dispatchEvent(new CustomEvent('viewport-change', { detail: { scale: 0.4 } }));
    detailset.remove();
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(false);

    other.append(detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');

    viewport.scale = 0.1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');

    detailset.remove();
    other.scale = 0.5;
    await elementIsStable(other);
    other.append(detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
  });

  it('stops camera demand when a diagram wrapper moves to the overlay slot', async () => {
    const wrapper = document.createElement('div');
    viewport.append(wrapper);
    wrapper.append(detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);

    wrapper.slot = 'overlay';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    wrapper.slot = '';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
  });

  it('finds the same-root viewport for diagram content projected through a shadow slot', async () => {
    const diagram = document.createElement('div');
    diagram.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
    viewport.append(diagram);
    diagram.append(detailset);
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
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
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');

    viewport.scale = 0.9;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('reduced');
  });

  it('does not discover a viewport across a shadow host', async () => {
    const diagram = document.createElement('div');
    const root = diagram.attachShadow({ mode: 'open' });
    viewport.append(diagram);
    root.append(detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(false);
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
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');

    detailset.querySelector('[slot="overview"]')?.remove();
    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.scale = 0.18;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('overview');
  });

  it('retains the offscreen detail level without notifications while the camera zooms elsewhere', async () => {
    const notifications = vi.fn();
    content.addEventListener('detail-level-change', notifications);
    detailset.style.position = 'absolute';
    detailset.style.left = '20000px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    viewport.scale = 4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await elementIsStable(content);

    expect(notifications).not.toHaveBeenCalled();
    expect(content.detailLevel).toBe('full');
  });

  it('tracks authored position and camera changes through native intersection', async () => {
    detailset.style.position = 'absolute';
    detailset.style.left = '900px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.x = 900;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);

    viewport.style.width = '100px';
    detailset.style.left = '1200px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
  });

  it('reconciles the final position after an authored host transition', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '0px', transition: 'left 30ms linear' });
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const completed = untilEvent(detailset, 'transitionend');
    detailset.style.left = '900px';
    await completed;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
  });

  it('tracks class and display changes without synchronous geometry reads', async () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.detailset-test-away { left: 900px; }');
    document.adoptedStyleSheets.push(sheet);

    try {
      detailset.style.position = 'absolute';
      await elementIsStable(viewport);
      await elementIsStable(detailset);
      const measure = vi.spyOn(detailset, 'getBoundingClientRect');
      detailset.classList.add('detailset-test-away');
      await elementIsStable(viewport);
      await elementIsStable(detailset);

      await expect.poll(() => content.eligible).toBe(false);
      expect(measure).not.toHaveBeenCalled();

      viewport.x = 900;
      await elementIsStable(viewport);
      await elementIsStable(detailset);

      await expect.poll(() => content.eligible).toBe(true);

      detailset.style.display = 'none';
      await elementIsStable(viewport);
      await elementIsStable(detailset);

      await expect.poll(() => content.eligible).toBe(false);

      detailset.style.display = '';
      await elementIsStable(viewport);
      await elementIsStable(detailset);

      await expect.poll(() => content.eligible).toBe(true);
    } finally {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(adopted => adopted !== sheet);
    }
  });

  it('tracks window clipping and page movement without synchronous host measurement', async () => {
    Object.assign(viewport.style, { position: 'fixed', left: '-500px', top: '0px' });
    window.dispatchEvent(new Event('resize'));
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    const measure = vi.spyOn(detailset, 'getBoundingClientRect');
    viewport.style.left = '0px';
    window.dispatchEvent(new Event('scroll'));
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(measure).not.toHaveBeenCalled();
  });

  it('tracks size changes crossing the viewing boundary without camera events', async () => {
    detailset.style.left = '-240px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    const camera = vi.fn();
    viewport.addEventListener('viewport-change', camera);
    detailset.style.width = '300px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(camera).not.toHaveBeenCalled();
  });

  it('uses native intersection semantics for zero width and restored size', async () => {
    detailset.style.width = '0px';
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(content.eligible).toBe(true);

    detailset.style.width = '120px';
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(content.eligible).toBe(true);
  });

  it('uses native intersection semantics for zero height and restored size', async () => {
    detailset.style.height = '0px';
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(content.eligible).toBe(true);

    detailset.style.height = '120px';
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(content.eligible).toBe(true);
  });

  it('includes native edge contact and becomes ineligible beyond the boundary', async () => {
    detailset.style.left = '400px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);

    detailset.style.left = '401px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    detailset.style.left = '399px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
  });

  it('follows flow layout inside a diagram without camera or host attribute changes', async () => {
    const wrapper = document.createElement('div');
    const preceding = document.createElement('div');
    Object.assign(wrapper.style, { position: 'absolute', width: '240px' });
    preceding.style.height = '10px';
    viewport.append(wrapper);
    Object.assign(detailset.style, { position: 'relative', inset: 'auto' });
    wrapper.append(preceding, detailset);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);

    preceding.style.height = '400px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    preceding.style.height = '10px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
  });

  it('stops visual demand while hidden and uses the current scale when visible again', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await elementIsStable(detailset);

    expect(detailset.querySelector('[slot="reduced"]')?.checkVisibility()).toBe(true);
  });

  it('ignores rendering skip notifications from descendant content', async () => {
    const descendant = document.createElement('div');
    content.append(descendant);
    const event = new Event('contentvisibilityautostatechange', { bubbles: true });
    Object.defineProperty(event, 'skipped', { value: true });
    descendant.dispatchEvent(event);
    await elementIsStable(detailset);

    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
  });

  it('lets native intersection suppress nested detailsets in unselected ancestor representations', async () => {
    const nested = document.createElement('nve-viewport-detailset');
    Object.assign(nested.style, { width: '100px', height: '60px' });
    const inner = document.createElement('nve-viewport-detail');
    inner.textContent = 'Nested content';
    nested.append(inner);
    content.append(nested);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => inner.eligible).toBe(true);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => inner.eligible).toBe(false);

    viewport.scale = 1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => inner.eligible).toBe(true);
    expect(inner.detailLevel).toBe('full');
  });

  it('performs no synchronous host measurement for camera pan and zoom', async () => {
    const measure = vi.spyOn(detailset, 'getBoundingClientRect');
    viewport.x = 10;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(measure).not.toHaveBeenCalled();
  });

  it('renders a changed detail level without synchronous host or viewport measurements', async () => {
    const peer = document.createElement('nve-viewport-detailset');
    Object.assign(peer.style, { width: '200px', height: '120px' });
    peer.append(document.createElement('nve-viewport-detail'));
    viewport.append(peer);
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(peer);
    const viewportMeasure = vi.spyOn(viewport, 'getBoundingClientRect');
    const hostMeasure = vi.spyOn(detailset, 'getBoundingClientRect');
    const peerMeasure = vi.spyOn(peer, 'getBoundingClientRect');
    const render = vi.spyOn(detailset, 'render');
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(render).toHaveBeenCalledOnce();
    expect(viewportMeasure).not.toHaveBeenCalled();
    expect(hostMeasure).not.toHaveBeenCalled();
    expect(peerMeasure).not.toHaveBeenCalled();
  });

  it('does not schedule rendering for pan or zoom within the current detail band', async () => {
    const render = vi.spyOn(detailset, 'render');
    viewport.x = 1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    viewport.scale = 1.1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');

    await waitForAnimationFrames(3);

    expect(render).not.toHaveBeenCalled();
  });

  it('retains current camera scale offscreen without scheduling rendering', async () => {
    detailset.style.left = '10000px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    const render = vi.spyOn(detailset, 'render');
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await waitForAnimationFrames(3);

    expect(render).not.toHaveBeenCalled();

    detailset.querySelector('[slot="reduced"]')?.remove();
    viewport.x = 10000;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
  });
});
