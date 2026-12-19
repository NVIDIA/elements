// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from 'vitest';
import { html } from 'lit';
import { createFixture, removeFixture } from '@internals/testing';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { EditorView, activateHover, hoverTooltip, showTooltip, type Tooltip } from '@codemirror/view';
import { autocompletion, completionStatus, startCompletion } from '@codemirror/autocomplete';
import styles from '../editing-surface.css?inline';
import { createTooltipExtension } from './tooltips.extension.js';

async function tooltipFixture(extension: Extension = [], doc = 'a') {
  const fixture = await createFixture(html`<div></div>`);
  const host = document.createElement('div');
  fixture.append(host);
  const root = host.attachShadow({ mode: 'open' });
  const stylesheet = new CSSStyleSheet();
  stylesheet.replaceSync(styles);
  root.adoptedStyleSheets = [stylesheet];
  const mount = document.createElement('div');
  const parent = document.createElement('div');
  parent.dataset.codeTooltips = '';
  parent.popover = 'manual';
  root.append(mount, parent);
  const view = new EditorView({
    parent: mount,
    root,
    state: EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: [createTooltipExtension(parent), extension]
    })
  });
  return { fixture, host, root, parent, view };
}

function completions(): Extension {
  return autocompletion({
    activateOnTyping: false,
    interactionDelay: 0,
    override: [
      () => ({
        from: 0,
        options: [
          { label: 'apple', info: 'Apple documentation' },
          { label: 'apricot', info: 'Apricot documentation' }
        ]
      })
    ]
  });
}

function key(view: EditorView, value: string) {
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
}

describe('native editor top-layer tooltips', () => {
  const fixtures: HTMLElement[] = [];
  const views: EditorView[] = [];
  afterEach(() => {
    for (const view of views.splice(0)) view.destroy();
    for (const fixture of fixtures.splice(0)) removeFixture(fixture);
  });

  it('keeps completion focus, ARIA references, documentation and keyboard behavior in one shadow root', async () => {
    const setup = await tooltipFixture(completions());
    fixtures.push(setup.fixture);
    views.push(setup.view);
    const { view, root, parent } = setup;
    view.focus();
    startCompletion(view);
    await expect.poll(() => completionStatus(view.state)).toBe('active');
    expect(parent.matches(':popover-open')).toBe(true);
    expect(root.activeElement).toBe(view.contentDOM);
    const listId = view.contentDOM.getAttribute('aria-controls');
    expect(listId).toBeTruthy();
    expect(root.getElementById(listId ?? '')?.getAttribute('role')).toBe('listbox');
    const selectedId = view.contentDOM.getAttribute('aria-activedescendant');
    expect(root.getElementById(selectedId ?? '')?.getAttribute('role')).toBe('option');
    await expect.poll(() => root.querySelector('.cm-completionInfo')?.textContent).toContain('Apple documentation');
    key(view, 'ArrowDown');
    key(view, 'Enter');
    expect(view.state.doc.toString()).toBe('apricot');
    expect(parent.matches(':popover-open')).toBe(false);
    startCompletion(view);
    await expect.poll(() => completionStatus(view.state)).toBe('active');
    key(view, 'Escape');
    expect(completionStatus(view.state)).toBeNull();
    expect(parent.matches(':popover-open')).toBe(false);
  });

  it('preserves native pointer acceptance without moving focus into the popover', async () => {
    const setup = await tooltipFixture(completions());
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.view.focus();
    startCompletion(setup.view);
    await expect.poll(() => setup.root.querySelector('[role=option]')).toBeTruthy();
    setup.root
      .querySelector('[role=option]')
      ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    expect(setup.view.state.doc.toString()).toBe('apple');
    expect(setup.root.activeElement).toBe(setup.view.contentDOM);
    expect(setup.parent.matches(':popover-open')).toBe(false);
  });

  it('uses one overlay palette for completion choices and their documentation', async () => {
    const setup = await tooltipFixture(completions());
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.parent.style.setProperty('--nve-sys-layer-overlay-background', 'rgb(32, 34, 36)');
    setup.parent.style.setProperty('--nve-sys-layer-overlay-color', 'rgb(230, 232, 234)');
    setup.parent.style.setProperty('--nve-sys-layer-popover-background', 'rgb(255, 255, 255)');
    setup.parent.style.setProperty('--nve-sys-layer-popover-color', 'rgb(0, 0, 0)');
    setup.view.focus();
    startCompletion(setup.view);
    await expect
      .poll(() => setup.root.querySelector('.cm-completionInfo')?.textContent)
      .toContain('Apple documentation');
    const choices = setup.root.querySelector<HTMLElement>('.cm-tooltip-autocomplete');
    const documentation = setup.root.querySelector<HTMLElement>('.cm-completionInfo');
    expect(choices).not.toBeNull();
    expect(documentation).not.toBeNull();
    expect(getComputedStyle(choices!).backgroundColor).toBe('rgb(32, 34, 36)');
    expect(getComputedStyle(choices!).color).toBe('rgb(230, 232, 234)');
    expect(getComputedStyle(documentation!).backgroundColor).toBe('rgb(32, 34, 36)');
    expect(getComputedStyle(documentation!).color).toBe('rgb(230, 232, 234)');
  });

  it('uses native hover lifecycle and dismisses hover on Escape', async () => {
    const hover = hoverTooltip(() => ({
      pos: 0,
      create: () => {
        const dom = document.createElement('div');
        dom.textContent = 'Hover information';
        return { dom };
      }
    }));
    const setup = await tooltipFixture(hover);
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.view.focus();
    activateHover(setup.view, 0, 1);
    await expect.poll(() => setup.parent.matches(':popover-open')).toBe(true);
    expect(setup.parent.textContent).toContain('Hover information');
    key(setup.view, 'Escape');
    expect(setup.parent.matches(':popover-open')).toBe(false);
  });

  it('routes Escape from focused native tooltip content back through editor commands', async () => {
    const hover = hoverTooltip(() => ({
      pos: 0,
      create: () => {
        const dom = document.createElement('div');
        const button = document.createElement('button');
        button.textContent = 'Details';
        dom.append(button);
        return { dom };
      }
    }));
    const setup = await tooltipFixture(hover);
    fixtures.push(setup.fixture);
    views.push(setup.view);
    activateHover(setup.view, 0, 1);
    await expect.poll(() => setup.parent.matches(':popover-open')).toBe(true);
    const button = setup.parent.querySelector('button');
    if (!button) throw new Error('Missing native tooltip control');
    button.focus();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(setup.parent.matches(':popover-open')).toBe(false);
    expect(setup.root.activeElement).toBe(setup.view.contentDOM);
  });

  it('keeps split-pane popovers independent and releases native content when a view ends', async () => {
    const tooltip = showTooltip.of({ pos: 0, create: () => ({ dom: document.createElement('div') }) });
    const first = await tooltipFixture(tooltip);
    const second = await tooltipFixture(tooltip);
    fixtures.push(first.fixture, second.fixture);
    views.push(first.view, second.view);
    first.view.focus();
    await expect.poll(() => first.parent.matches(':popover-open')).toBe(true);
    second.view.focus();
    await expect.poll(() => second.parent.matches(':popover-open')).toBe(true);
    expect(first.parent.matches(':popover-open')).toBe(true);
    first.view.destroy();
    views.splice(views.indexOf(first.view), 1);
    expect(first.parent.matches(':popover-open')).toBe(false);
    expect(first.parent.children).toHaveLength(0);
    expect(second.parent.matches(':popover-open')).toBe(true);
    expect(first.parent.isConnected).toBe(true);
  });

  it('escapes transformed clipping ancestors and remains hit-testable inside the viewport', async () => {
    const setup = await tooltipFixture(completions());
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.host.style.cssText =
      'width: 320px; height: 24px; --min-height: 0; overflow: hidden; transform: translateZ(0);';
    setup.view.focus();
    startCompletion(setup.view);
    await expect.poll(() => completionStatus(setup.view.state)).toBe('active');
    const tooltip = setup.root.querySelector<HTMLElement>('.cm-tooltip-autocomplete');
    if (!tooltip) throw new Error('Missing native completion popup');
    await expect.poll(() => tooltip.getBoundingClientRect().top > -1000).toBe(true);
    const rect = tooltip.getBoundingClientRect();
    expect(rect.bottom).toBeGreaterThan(setup.host.getBoundingClientRect().bottom);
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
    expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    const target = setup.root.elementFromPoint(rect.left + 8, rect.bottom - 3);
    expect(target?.closest('.cm-tooltip-autocomplete')).toBe(tooltip);
  });

  it('lets native scroll measurement hide and reveal an offscreen anchor', async () => {
    const tooltip = showTooltip.of({
      pos: 0,
      create: () => {
        const dom = document.createElement('div');
        dom.textContent = 'Tracked position';
        return { dom };
      }
    });
    const setup = await tooltipFixture(tooltip, Array.from({ length: 60 }, (_, index) => `line ${index}`).join('\n'));
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.view.dom.style.cssText = 'height: 80px; min-height: 0;';
    setup.view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
    const dom = setup.root.querySelector<HTMLElement>('.cm-tooltip');
    if (!dom) throw new Error('Missing tracked tooltip');
    await expect.poll(() => dom.getBoundingClientRect().top > -1000).toBe(true);
    setup.view.scrollDOM.scrollTop = 400;
    setup.view.scrollDOM.dispatchEvent(new Event('scroll'));
    await expect.poll(() => dom.getBoundingClientRect().top < -1000).toBe(true);
    setup.view.scrollDOM.scrollTop = 0;
    setup.view.scrollDOM.dispatchEvent(new Event('scroll'));
    await expect.poll(() => dom.getBoundingClientRect().top > -1000).toBe(true);
  });

  it('uses inherited overlay tokens and updates open popup colors without reconfiguring the editor', async () => {
    const set = StateEffect.define<Tooltip | null>();
    const field = StateField.define<Tooltip | null>({
      create: () => null,
      update: (value, transaction) => {
        const replacement = transaction.effects.find(effect => effect.is(set));
        return replacement ? replacement.value : value;
      },
      provide: value => showTooltip.from(value)
    });
    const setup = await tooltipFixture(field);
    fixtures.push(setup.fixture);
    views.push(setup.view);
    setup.parent.style.setProperty('--nve-sys-layer-overlay-background', 'rgb(12, 24, 36)');
    setup.parent.style.setProperty('--nve-sys-layer-overlay-color', 'rgb(240, 241, 242)');
    setup.parent.style.setProperty('--nve-sys-layer-popover-background', 'rgb(255, 255, 255)');
    setup.parent.style.setProperty('--nve-sys-layer-popover-color', 'rgb(0, 0, 0)');
    setup.view.dispatch({ effects: set.of({ pos: 0, create: () => ({ dom: document.createElement('div') }) }) });
    await expect.poll(() => setup.root.querySelector('.cm-tooltip')).toBeTruthy();
    const tooltip = setup.root.querySelector<HTMLElement>('.cm-tooltip');
    if (!tooltip) throw new Error('Missing native tooltip');
    expect(getComputedStyle(tooltip).backgroundColor).toBe('rgb(12, 24, 36)');
    expect(getComputedStyle(tooltip).color).toBe('rgb(240, 241, 242)');
    expect(getComputedStyle(setup.parent).pointerEvents).toBe('none');
    expect(getComputedStyle(tooltip).pointerEvents).toBe('auto');
    setup.parent.style.setProperty('--nve-sys-layer-overlay-background', 'rgb(230, 232, 234)');
    setup.parent.style.setProperty('--nve-sys-layer-overlay-color', 'rgb(32, 34, 36)');
    expect(getComputedStyle(tooltip).backgroundColor).toBe('rgb(230, 232, 234)');
    expect(getComputedStyle(tooltip).color).toBe('rgb(32, 34, 36)');
    expect(setup.parent.matches(':popover-open')).toBe(true);
  });
});
