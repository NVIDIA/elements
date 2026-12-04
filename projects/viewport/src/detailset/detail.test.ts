// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';
import { ViewportDetail, type ViewportDetailset } from '@nvidia-elements/viewport/detailset';
import type { Viewport } from '@nvidia-elements/viewport/viewport';
import '@nvidia-elements/viewport/detailset/define.js';

describe(ViewportDetail.metadata.tag, () => {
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
        <nve-viewport-detailset style="width:240px;height:180px">
          <nve-viewport-detail><label>Note <input value="Initial" /></label></nve-viewport-detail>
        </nve-viewport-detailset>
      </nve-viewport>`);
    const board = fixture.querySelector('nve-viewport-detailset');
    const view = fixture.querySelector('nve-viewport');
    const observer = fixture.querySelector('nve-viewport-detail');
    if (!board || !view || !observer) throw new Error('Missing detail fixture.');
    detailset = board;
    viewport = view;
    content = observer;
    await settle();
  });

  afterEach(() => removeFixture(fixture));

  it('defaults standalone content to overview without reporting lifecycle detail changes', async () => {
    const standalone = document.createElement('nve-viewport-detail');
    expect(standalone.detailLevel).toBe('overview');
    expect(standalone.eligible).toBe(false);
    const notifications: string[] = [];
    for (const type of ['detail-level-change', 'eligibility-change']) {
      standalone.addEventListener(type, event => notifications.push(event.type));
    }
    fixture.append(standalone);
    await elementIsStable(standalone);
    standalone.remove();
    expect(standalone.detailLevel).toBe('overview');
    expect(standalone.eligible).toBe(false);
    expect(notifications).toEqual([]);
  });

  it.each([
    { scale: 0.15, level: 'overview', events: ['eligibility-change'] },
    { scale: 1, level: 'full', events: ['detail-level-change', 'eligibility-change'] }
  ])('notifies the first $level request without fabricating a detail change', async ({ scale, level, events }) => {
    viewport.scale = scale;
    await settle();
    const observer = document.createElement('nve-viewport-detail');
    const notifications: { type: string; level: string; eligible: boolean }[] = [];
    for (const type of ['detail-level-change', 'eligibility-change']) {
      observer.addEventListener(type, event => {
        notifications.push({ type: event.type, level: observer.detailLevel, eligible: observer.eligible });
      });
    }
    detailset.append(observer);
    await settle();
    expect(notifications).toEqual(events.map(type => ({ type, level, eligible: true })));
  });

  it('keeps the default level for initially inactive content until it receives rendering demand', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '10000px' });
    await settle();
    const observer = document.createElement('nve-viewport-detail');
    const details: string[] = [];
    observer.addEventListener('detail-level-change', () => details.push(observer.detailLevel));
    detailset.append(observer);
    await settle();
    expect(observer.detailLevel).toBe('overview');
    expect(observer.eligible).toBe(false);
    viewport.scale = 0.4;
    await settle();
    expect(observer.detailLevel).toBe('overview');
    expect(details).toEqual([]);
    viewport.x = 10000;
    await settle();
    expect(observer.detailLevel).toBe('reduced');
    expect(observer.eligible).toBe(true);
    expect(details).toEqual(['reduced']);
  });

  it('exposes readonly local context without reflected state, roles, or a layout box', () => {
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

  it('commits both getters before plain bubbling notifications', async () => {
    const seen: { level: string; eligible: boolean; plain: boolean }[] = [];
    content.addEventListener('detail-level-change', event =>
      seen.push({
        level: content.detailLevel,
        eligible: content.eligible,
        plain: event.constructor === Event && !('detail' in event) && event.bubbles && event.composed
      })
    );
    viewport.scale = 0.4;
    await settle();
    expect(seen).toEqual([{ level: 'reduced', eligible: true, plain: true }]);
    viewport.scale = 0.15;
    await settle();
    expect(content.detailLevel).toBe('overview');
    expect(content.eligible).toBe(true);
  });

  it('retains detail while ineligible and requests the right level on reentry', async () => {
    detailset.style.position = 'absolute';
    detailset.style.left = '10000px';
    await settle();
    expect(content.eligible).toBe(false);
    viewport.scale = 0.15;
    await settle();
    expect(content.detailLevel).toBe('full');
    viewport.x = 10000;
    await settle();
    expect(content.detailLevel).toBe('overview');
    expect(content.eligible).toBe(true);
  });

  it('discards a superseded eligibility notification when the detail handler removes its host', async () => {
    Object.assign(detailset.style, { position: 'absolute', left: '10000px' });
    await settle();
    viewport.scale = 0.4;
    await settle();
    const eligibility: boolean[] = [];
    content.addEventListener('detail-level-change', () => {
      if (content.detailLevel === 'reduced') content.remove();
    });
    content.addEventListener('eligibility-change', () => eligibility.push(content.eligible));
    viewport.x = 10000;
    await settle();
    expect(content.detailLevel).toBe('reduced');
    expect(content.eligible).toBe(false);
    expect(eligibility).toEqual([false]);
  });

  it('requests no camera rendering for a detailset moved to an overlay slot', async () => {
    detailset.slot = 'overlay';
    await settle();
    expect(content.eligible).toBe(false);
    viewport.scale = 0.15;
    await settle();
    expect(content.detailLevel).toBe('full');
    detailset.slot = '';
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
  });

  it('updates directly assigned observers together before notifying either', async () => {
    const sibling = document.createElement('nve-viewport-detail');
    sibling.textContent = 'Second renderer';
    detailset.append(sibling);
    await settle();
    let coherent = true;
    content.addEventListener('detail-level-change', () => {
      coherent &&= sibling.detailLevel === content.detailLevel && sibling.eligible === content.eligible;
    });
    viewport.scale = 0.4;
    await settle();
    expect(coherent).toBe(true);
    expect(sibling.detailLevel).toBe('reduced');
  });

  it('tracks assigned branch moves without a new camera event', async () => {
    content.slot = 'reduced';
    await settle();
    expect(content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');
    viewport.scale = 0.4;
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('reduced');
    content.slot = 'unmanaged';
    await settle();
    expect(content.eligible).toBe(false);
  });

  it('does not infer a context for deeper descendants or standalone hosts', async () => {
    const wrapper = document.createElement('div');
    detailset.append(wrapper);
    wrapper.append(content);
    await settle();
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(false);
    fixture.append(content);
    await elementIsStable(content);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(false);
  });

  it('retains detached detail and authored control identity on reconnect', async () => {
    const input = content.querySelector('input');
    if (!input) throw new Error('Missing input.');
    input.value = 'Retained edit';
    const notifications: { type: string; level: string; eligible: boolean }[] = [];
    for (const type of ['detail-level-change', 'eligibility-change']) {
      content.addEventListener(type, event => {
        notifications.push({ type: event.type, level: content.detailLevel, eligible: content.eligible });
      });
    }
    content.remove();
    expect(content.eligible).toBe(false);
    expect(content.detailLevel).toBe('full');
    expect(notifications).toEqual([{ type: 'eligibility-change', level: 'full', eligible: false }]);
    viewport.scale = 0.15;
    await settle();
    expect(notifications).toHaveLength(1);
    detailset.append(content);
    await settle();
    expect(content.eligible).toBe(true);
    expect(content.detailLevel).toBe('overview');
    expect(content.querySelector('input')).toBe(input);
    expect(input.value).toBe('Retained edit');
    expect(notifications).toEqual([
      { type: 'eligibility-change', level: 'full', eligible: false },
      { type: 'detail-level-change', level: 'overview', eligible: true },
      { type: 'eligibility-change', level: 'overview', eligible: true }
    ]);
  });

  it('initializes an observer upgraded after its detailset has already committed', async () => {
    const tag = 'late-detail-' + crypto.randomUUID();
    const late = document.createElement(tag);
    late.textContent = 'Late observer';
    detailset.append(late);
    await settle();
    class LateContent extends ViewportDetail {}
    customElements.define(tag, LateContent);
    await settle();
    expect(late).toBeInstanceOf(LateContent);
    if (!(late instanceof LateContent)) throw new Error('Late content did not upgrade.');
    expect(late.eligible).toBe(true);
    expect(late.detailLevel).toBe('full');
  });

  it('does not let the old owner overwrite a moved observer after the new owner commits', async () => {
    const other = document.createElement('nve-viewport-detailset');
    Object.assign(other.style, { width: '240px', height: '100px' });
    viewport.append(other);
    await settle();
    other.append(content);
    await elementIsStable(other);
    detailset.requestUpdate();
    await settle();
    expect(content.parentElement).toBe(other);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
  });

  it('coordinates native rendering skip without changing chosen detail', async () => {
    const frame = detailset.shadowRoot?.querySelector('.frame');
    if (!frame) throw new Error('Missing presentation frame.');
    for (const skipped of [true, false]) {
      const event = new Event('contentvisibilityautostatechange');
      Object.defineProperty(event, 'skipped', { value: skipped });
      frame.dispatchEvent(event);
      await elementIsStable(detailset);
      expect(content.eligible).toBe(!skipped);
      expect(content.detailLevel).toBe('full');
    }
  });

  it('does not replay presentation notifications for replacement application descendants', async () => {
    let changes = 0;
    content.addEventListener('detail-level-change', () => changes++);
    content.addEventListener('eligibility-change', () => changes++);
    content.replaceChildren(document.createElement('canvas'));
    await elementIsStable(content);
    await settle();
    expect(changes).toBe(0);
    expect(content.detailLevel).toBe('full');
    expect(content.eligible).toBe(true);
  });
});
