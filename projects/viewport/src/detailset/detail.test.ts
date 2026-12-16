// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { ViewportDetail } from '@nvidia-elements/viewport/detailset';
import type { ViewportDetailSet } from '@nvidia-elements/viewport/detailset';
import type { Viewport } from '@nvidia-elements/viewport/viewport';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetail.metadata.tag, () => {
  let fixture: HTMLElement;
  let detailset: ViewportDetailSet;
  let viewport: Viewport;
  let content: ViewportDetail;

  beforeEach(async () => {
    fixture = await createFixture(
      html` <nve-viewport style="width:400px;height:300px">
        <nve-viewport-detailset style="width:240px;height:180px">
          <nve-viewport-detail
            ><label>Note <input value="Initial" /></label
          ></nve-viewport-detail>
        </nve-viewport-detailset>
      </nve-viewport>`
    );
    const board = fixture.querySelector('nve-viewport-detailset');
    const view = fixture.querySelector('nve-viewport');
    const detail = fixture.querySelector('nve-viewport-detail');
    if (!board || !view || !detail) {
      throw new Error('Missing detail fixture.');
    }
    detailset = board;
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

  it('exposes readonly detail state without reflected attributes, roles, or a layout box', () => {
    expect(customElements.get(ViewportDetail.metadata.tag)).toBe(ViewportDetail);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
    expect(Object.getOwnPropertyDescriptor(ViewportDetail.prototype, 'eligible')?.set).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(ViewportDetail.prototype, 'detailLevel')?.set).toBeUndefined();
    expect(content.hasAttribute('eligible')).toBe(false);
    expect(content.hasAttribute('detail-level')).toBe(false);
    expect(content.hasAttribute('role')).toBe(false);
    expect(content.hasAttribute('tabindex')).toBe(false);
    expect(getComputedStyle(content).display).toBe('contents');
  });

  it('defaults standalone content to overview and ineligible without lifecycle notifications', async () => {
    const standalone = document.createElement('nve-viewport-detail');

    expect(standalone.detailLevel).toBe('overview');
    expect(standalone.eligible).toBe(false);

    const notifications: string[] = [];
    standalone.addEventListener('detail-level-change', event => {
      notifications.push(event.type);
    });
    standalone.addEventListener('eligibility-change', event => {
      notifications.push(event.type);
    });
    fixture.append(standalone);
    await elementIsStable(standalone);
    standalone.remove();

    expect(standalone.detailLevel).toBe('overview');
    expect(standalone.eligible).toBe(false);
    expect(notifications).toEqual([]);
  });

  it('reports initial overview eligibility without a detail level change', async () => {
    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const detail = document.createElement('nve-viewport-detail');
    const notifications: { type: string; level: string; eligible: boolean }[] = [];
    detail.addEventListener('detail-level-change', event => {
      notifications.push({ type: event.type, level: detail.detailLevel, eligible: detail.eligible });
    });
    detail.addEventListener('eligibility-change', event => {
      notifications.push({ type: event.type, level: detail.detailLevel, eligible: detail.eligible });
    });
    detailset.append(detail);
    await elementIsStable(detailset);
    await elementIsStable(detail);

    expect(notifications).toEqual([{ type: 'eligibility-change', level: 'overview', eligible: true }]);
  });

  it('reports initial full detail level and eligibility', async () => {
    viewport.scale = 1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const detail = document.createElement('nve-viewport-detail');
    const notifications: { type: string; level: string; eligible: boolean }[] = [];
    detail.addEventListener('detail-level-change', event => {
      notifications.push({ type: event.type, level: detail.detailLevel, eligible: detail.eligible });
    });
    detail.addEventListener('eligibility-change', event => {
      notifications.push({ type: event.type, level: detail.detailLevel, eligible: detail.eligible });
    });
    detailset.append(detail);
    await elementIsStable(detailset);
    await elementIsStable(detail);

    expect(notifications).toEqual([
      { type: 'detail-level-change', level: 'full', eligible: true },
      { type: 'eligibility-change', level: 'full', eligible: true }
    ]);
  });

  it('keeps the default level for initially ineligible content until it receives rendering demand', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '10000px' });
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    const detail = document.createElement('nve-viewport-detail');
    const details: string[] = [];
    detail.addEventListener('detail-level-change', () => {
      details.push(detail.detailLevel);
    });
    detailset.append(detail);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(detail.detailLevel).toBe('overview');
    await expect.poll(() => detail.eligible).toBe(false);

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(detail);

    expect(detail.detailLevel).toBe('overview');
    expect(details).toEqual([]);

    viewport.x = 10000;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => detail.eligible).toBe(true);
    await elementIsStable(detail);

    expect(detail.detailLevel).toBe('reduced');
    expect(details).toEqual(['reduced']);
  });

  it('does not receive state from a detailset unless directly parented by it', async () => {
    const wrapper = document.createElement('div');
    detailset.append(wrapper);
    wrapper.append(content);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(false);

    fixture.append(content);
    await elementIsStable(content);

    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(false);
  });

  it('tracks assigned slot changes without a new camera event', async () => {
    content.slot = 'reduced';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');

    content.slot = 'unmanaged';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);
  });

  it('does not treat a slot named default as the unnamed slot', async () => {
    content.slot = 'default';
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    content.slot = '';
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
  });

  it('becomes ineligible in the overlay slot and receives the current detail level on return', async () => {
    detailset.slot = 'overlay';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');

    detailset.slot = '';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
  });

  it('reports native rendering skip through eligibility without changing detail level', async () => {
    const frame = detailset.shadowRoot?.querySelector('.frame');
    assert.exists(frame);
    const skipped = new Event('contentvisibilityautostatechange');
    Object.defineProperty(skipped, 'skipped', { value: true });
    frame.dispatchEvent(skipped);
    await elementIsStable(detailset);

    expect(content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');

    const resumed = new Event('contentvisibilityautostatechange');
    Object.defineProperty(resumed, 'skipped', { value: false });
    frame.dispatchEvent(resumed);
    await elementIsStable(detailset);

    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('full');
  });

  it('dispatches a bubbling, composed detail-level-change event after updating both getters', async () => {
    const seen: { level: string; eligible: boolean; plain: boolean }[] = [];
    content.addEventListener('detail-level-change', event => {
      seen.push({
        level: content.detailLevel,
        eligible: content.eligible,
        plain: event.constructor === Event && !('detail' in event) && event.bubbles && event.composed
      });
    });
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(content);

    expect(seen).toEqual([{ level: 'reduced', eligible: true, plain: true }]);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
  });

  it('coalesces parent state assignments into one detail notification', async () => {
    const levelChanged = vi.fn();
    const eligibilityChanged = vi.fn();
    content.addEventListener('detail-level-change', () => {
      levelChanged(content.detailLevel);
    });
    content.addEventListener('eligibility-change', eligibilityChanged);

    detailset.reducedThreshold = 2;
    detailset['performUpdate']();

    expect(content.detailLevel).toBe('reduced');
    expect(levelChanged).not.toHaveBeenCalled();

    detailset.overviewThreshold = 1.5;
    detailset['performUpdate']();

    expect(content.detailLevel).toBe('overview');
    expect(levelChanged).not.toHaveBeenCalled();

    await elementIsStable(detailset);
    await elementIsStable(content);

    expect(levelChanged).toHaveBeenCalledExactlyOnceWith('overview');
    expect(eligibilityChanged).not.toHaveBeenCalled();
  });

  it('updates directly assigned details together before notifying either', async () => {
    const sibling = document.createElement('nve-viewport-detail');
    sibling.textContent = 'Second renderer';
    detailset.append(sibling);
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(sibling);

    const contentChanged = vi.fn();
    const siblingChanged = vi.fn();
    content.addEventListener('detail-level-change', () => {
      contentChanged({
        content: { level: content.detailLevel, eligible: content.eligible },
        sibling: { level: sibling.detailLevel, eligible: sibling.eligible }
      });
    });
    sibling.addEventListener('detail-level-change', () => {
      siblingChanged({
        content: { level: content.detailLevel, eligible: content.eligible },
        sibling: { level: sibling.detailLevel, eligible: sibling.eligible }
      });
    });

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(content);
    await elementIsStable(sibling);

    const expected = {
      content: { level: 'reduced', eligible: true },
      sibling: { level: 'reduced', eligible: true }
    };
    expect(contentChanged).toHaveBeenCalledExactlyOnceWith(expected);
    expect(siblingChanged).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it('reports initial eligibility when a detail level handler synchronously updates the detailset', async () => {
    const first = document.createElement('nve-viewport-detail');
    const second = document.createElement('nve-viewport-detail');
    const firstEligibility: boolean[] = [];
    const secondEligibility: boolean[] = [];
    let coherent = true;
    first.addEventListener(
      'detail-level-change',
      () => {
        detailset.reducedThreshold = 2;
        detailset['performUpdate']();
      },
      { once: true }
    );
    first.addEventListener('eligibility-change', () => {
      firstEligibility.push(first.eligible);
      coherent &&= first.detailLevel === second.detailLevel && first.eligible === second.eligible;
    });
    second.addEventListener('eligibility-change', () => {
      secondEligibility.push(second.eligible);
      coherent &&= first.detailLevel === second.detailLevel && first.eligible === second.eligible;
    });

    detailset.append(first, second);
    await elementIsStable(detailset);
    await elementIsStable(first);
    await elementIsStable(second);

    expect(first.detailLevel).toBe('reduced');
    expect(second.detailLevel).toBe('reduced');
    expect(first.eligible).toBe(true);
    expect(second.eligible).toBe(true);
    expect(firstEligibility).toEqual([true]);
    expect(secondEligibility).toEqual([true]);
    expect(coherent).toBe(true);
  });

  it('reports initial eligibility after reconnecting from its notification', async () => {
    const detail = document.createElement('nve-viewport-detail');
    const eligibilityChanged = vi.fn();
    detail.addEventListener('eligibility-change', () => {
      eligibilityChanged(detail.eligible);
    });
    detail.addEventListener(
      'eligibility-change',
      () => {
        detail.remove();
        detailset.append(detail);
      },
      { once: true }
    );

    detailset.append(detail);
    await elementIsStable(detailset);
    await elementIsStable(detail);

    expect(detail.eligible).toBe(true);
    expect(eligibilityChanged).toHaveBeenCalledTimes(3);
    expect(eligibilityChanged).toHaveBeenNthCalledWith(1, true);
    expect(eligibilityChanged).toHaveBeenNthCalledWith(2, false);
    expect(eligibilityChanged).toHaveBeenNthCalledWith(3, true);
  });

  it('suppresses initial ineligibility while disconnected and reports it on reconnect', async () => {
    const detail = document.createElement('nve-viewport-detail');
    detail.slot = 'reduced';
    const eligibilityChanged = vi.fn();
    detail.addEventListener('eligibility-change', () => {
      eligibilityChanged(detail.eligible);
    });

    detailset.append(detail);
    detailset['performUpdate']();
    detail.remove();
    await elementIsStable(detail);

    expect(eligibilityChanged).not.toHaveBeenCalled();

    detailset.append(detail);
    await elementIsStable(detailset);
    await elementIsStable(detail);

    expect(eligibilityChanged).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('discards a superseded eligibility notification when the detail handler removes its host', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '10000px' });
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const eligibility: boolean[] = [];
    content.addEventListener('detail-level-change', () => {
      if (content.detailLevel === 'reduced') {
        content.remove();
      }
    });
    content.addEventListener('eligibility-change', () => {
      eligibility.push(content.eligible);
    });
    viewport.x = 10000;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.parentElement).toBeNull();
    await elementIsStable(content);

    expect(content.detailLevel).toBe('reduced');
    await expect.poll(() => content.eligible).toBe(false);
    expect(eligibility).toEqual([false]);
  });

  it('reports pending ineligibility when disconnected before notification', async () => {
    const sibling = document.createElement('nve-viewport-detail');
    const overview = document.createElement('div');
    overview.slot = 'overview';
    overview.textContent = 'Overview';
    detailset.append(sibling, overview);
    await elementIsStable(detailset);
    await elementIsStable(sibling);

    expect(content.eligible).toBe(true);
    expect(sibling.eligible).toBe(true);

    const eligibilityChanged = vi.fn();
    sibling.addEventListener('eligibility-change', () => {
      eligibilityChanged(sibling.eligible);
    });
    content.addEventListener('eligibility-change', () => sibling.remove(), { once: true });

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(content);
    await elementIsStable(sibling);

    expect(sibling.isConnected).toBe(false);
    expect(sibling.eligible).toBe(false);
    expect(eligibilityChanged).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('delivers a missed level change when a sibling handler disconnects content before notification', async () => {
    viewport.scale = 0.4;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    const sibling = document.createElement('nve-viewport-detail');
    detailset.append(sibling);
    await elementIsStable(detailset);

    await expect.poll(() => sibling.eligible).toBe(true);
    await elementIsStable(sibling);

    expect(sibling.detailLevel).toBe('reduced');

    const render = vi.fn();
    sibling.addEventListener('detail-level-change', () => {
      render(sibling.detailLevel);
    });
    content.addEventListener(
      'detail-level-change',
      () => {
        sibling.remove();
      },
      { once: true }
    );

    viewport.scale = 1;
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(content);
    await elementIsStable(sibling);

    expect(sibling.isConnected).toBe(false);
    expect(sibling.detailLevel).toBe('full');
    expect(render).not.toHaveBeenCalled();

    detailset.append(sibling);
    await elementIsStable(detailset);
    await elementIsStable(sibling);

    await expect.poll(() => sibling.eligible).toBe(true);
    expect(render).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledWith('full');
  });

  it('retains the detail level while ineligible and updates it on reentry', async () => {
    detailset.style.position = 'absolute';
    detailset.style.left = '10000px';
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(false);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(content.detailLevel).toBe('full');

    viewport.x = 10000;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
  });

  it('retains the detached detail level and authored control identity on reconnect', async () => {
    const input = content.querySelector('input');
    assert.isNotNull(input);
    input.value = 'Retained edit';
    const notifications: { type: string; level: string; eligible: boolean }[] = [];
    content.addEventListener('detail-level-change', event => {
      notifications.push({ type: event.type, level: content.detailLevel, eligible: content.eligible });
    });
    content.addEventListener('eligibility-change', event => {
      notifications.push({ type: event.type, level: content.detailLevel, eligible: content.eligible });
    });
    content.remove();

    await expect.poll(() => content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');
    expect(notifications).toEqual([{ type: 'eligibility-change', level: 'full', eligible: false }]);

    viewport.scale = 0.15;
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(notifications).toHaveLength(1);

    detailset.append(content);
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    await elementIsStable(content);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
    expect(content.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
    expect(notifications).toEqual([
      { type: 'eligibility-change', level: 'full', eligible: false },
      { type: 'detail-level-change', level: 'overview', eligible: true },
      { type: 'eligibility-change', level: 'overview', eligible: true }
    ]);
  });

  it('keeps moved detail state independent of its previous owner', async () => {
    const remaining = document.createElement('nve-viewport-detail');
    detailset.append(remaining);
    const other = document.createElement('nve-viewport-detailset');
    other.reducedThreshold = 2;
    Object.assign(other.style, { width: '240px', height: '100px' });
    viewport.append(other);
    await elementIsStable(viewport);
    await elementIsStable(detailset);
    other.append(content);
    await elementIsStable(other);
    await elementIsStable(content);

    await expect.poll(() => content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
    expect(remaining.detailLevel).toBe('full');

    const levelChanged = vi.fn();
    const eligibilityChanged = vi.fn();
    content.addEventListener('detail-level-change', levelChanged);
    content.addEventListener('eligibility-change', eligibilityChanged);

    detailset.overviewThreshold = 2;
    detailset.reducedThreshold = 3;
    await elementIsStable(detailset);
    await elementIsStable(remaining);
    await elementIsStable(content);

    expect(remaining.detailLevel).toBe('overview');
    expect(content.parentElement).toBe(other);
    expect(content.detailLevel).toBe('reduced');
    expect(content.eligible).toBe(true);
    expect(levelChanged).not.toHaveBeenCalled();
    expect(eligibilityChanged).not.toHaveBeenCalled();
  });

  it('does not replay detail state notifications for replacement application descendants', async () => {
    let changes = 0;
    content.addEventListener('detail-level-change', () => {
      changes++;
    });
    content.addEventListener('eligibility-change', () => {
      changes++;
    });
    content.replaceChildren(document.createElement('canvas'));
    await elementIsStable(content);
    await elementIsStable(viewport);
    await elementIsStable(detailset);

    expect(changes).toBe(0);
    expect(content.detailLevel).toBe('full');
    await expect.poll(() => content.eligible).toBe(true);
  });
});
