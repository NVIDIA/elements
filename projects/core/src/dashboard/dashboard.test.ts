// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { assert, afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { createFixture, elementIsStable, removeFixture, required } from '@internals/testing';
import { Dashboard } from './dashboard.js';
import type { DashboardLayout } from './dashboard.types.js';
import type { DashboardPanel } from './panel/panel.js';
import { normalizeDashboardValue } from './utils/layout.utils.js';
import './define.js';
import '@nvidia-elements/core/button/define.js';

const initial = {
  version: 1,
  grid: { flow: 'vertical', tracks: 4 },
  items: [
    { id: 'a', column: 0, row: 0, columnSpan: 2, rowSpan: 2 },
    { id: 'b', column: 2, row: 0, columnSpan: 2, rowSpan: 2 }
  ]
} satisfies DashboardLayout;

function requireElement<Tag extends keyof HTMLElementTagNameMap>(
  parent: ParentNode,
  selector: Tag
): HTMLElementTagNameMap[Tag];
function requireElement<Match extends Element = Element>(parent: ParentNode, selector: string): Match;
function requireElement(parent: ParentNode, selector: string): Element {
  return required(parent.querySelector(selector), `Expected an element matching ${selector}`);
}

function requireShadowRoot(element: Element) {
  return required(element.shadowRoot, `Expected a shadow root for ${element.localName}`);
}

describe(Dashboard.metadata.tag, () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    if (fixture) {
      removeFixture(fixture);
    }

    vi.restoreAllMocks();
  });

  async function createDashboard() {
    fixture = await createFixture(
      html`<nve-dashboard autosettle .value=${initial} rearrangeable style="width:608px;height:300px;--gap:8px">
        <nve-dashboard-panel id="a"
          ><nve-dashboard-panel-header>First<button slot="suffix">Action</button></nve-dashboard-panel-header
          ><input value="unsaved"
        /></nve-dashboard-panel>
        <nve-dashboard-panel id="b"
          ><nve-dashboard-panel-header>Second</nve-dashboard-panel-header>Content</nve-dashboard-panel
        >
      </nve-dashboard>`
    );

    const dashboard = requireElement(fixture, 'nve-dashboard');

    await elementIsStable(dashboard);
    await vi.waitFor(() => expect(requireElement<HTMLElement>(dashboard, '#a').style.width).not.toBe(''));
    await elementIsStable(requireElement(dashboard, 'nve-dashboard-panel'));

    return dashboard;
  }

  function control(panel: DashboardPanel, action: string) {
    return requireElement<HTMLElement>(requireShadowRoot(panel), `[data-dashboard-action="${action}"]`);
  }

  function getGrip(panel: DashboardPanel, action: string) {
    return required(control(panel, action).closest<HTMLElement>('.grip'), `Expected a grip for the ${action} control`);
  }

  const key = (element: HTMLElement, value: string) => {
    for (const type of ['keydown', 'keyup']) {
      element.dispatchEvent(
        new KeyboardEvent(type, { key: value, code: value, bubbles: true, composed: true, cancelable: true })
      );
    }
  };

  const pointer = (type: string, x: number, y: number) =>
    new PointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: 5,
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
      bubbles: true,
      composed: true,
      cancelable: true
    });

  it('keeps fractional row sizes and gaps in layout pixels inside a scaled presentation', async () => {
    fixture = await createFixture(html`
      <div style="transform: scale(0.5)">
        <nve-dashboard .value=${initial} style="width:608px; --row-size:120.5px; --gap:8px">
          <nve-dashboard-panel id="a">First</nve-dashboard-panel>
          <nve-dashboard-panel id="b">Second</nve-dashboard-panel>
        </nve-dashboard>
      </div>
    `);
    const panel = requireElement(fixture, 'nve-dashboard-panel');
    await vi.waitFor(() => expect(panel.offsetWidth).toBeGreaterThan(0));
    expect(panel.offsetWidth).toBe(300);
    expect(panel.offsetHeight).toBe(249);
    expect(panel.getBoundingClientRect().height).toBeCloseTo(124.5);
  });

  it('should size its viewport and render scrollable panels in an auto-height parent', async () => {
    const layout = {
      ...initial,
      items: [{ id: 'overview', column: 0, row: 0, columnSpan: 2, rowSpan: 5 }]
    };
    fixture = await createFixture(html`
      <div style="width: 600px">
        <nve-dashboard .value=${layout}>
          <nve-dashboard-panel id="overview">
            <nve-dashboard-panel-header>Overview</nve-dashboard-panel-header>
            Application content
          </nve-dashboard-panel>
        </nve-dashboard>
      </div>
    `);
    const parent = requireElement(fixture, 'div');
    const dashboard = requireElement(parent, 'nve-dashboard');
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    await elementIsStable(dashboard);

    const viewport = requireElement<HTMLElement>(requireShadowRoot(dashboard), '.viewport');
    expect(dashboard.offsetHeight).toBe(400);
    expect(viewport.clientHeight).toBe(400);
    await vi.waitFor(() => expect(panel.offsetHeight).toBeGreaterThan(viewport.clientHeight));
    viewport.scrollTop = viewport.scrollHeight;
    expect(viewport.scrollTop).toBeGreaterThan(0);

    parent.style.height = '560px';
    await vi.waitFor(() => expect(viewport.clientHeight).toBe(560));
  });

  it('locks and unlocks movement and resizing while keeping application content interactive', async () => {
    expect(new Dashboard().rearrangeable).toBe(false);

    const dashboard = await createDashboard();
    const panel = requireElement<DashboardPanel>(dashboard, '#a');
    const input = requireElement(panel, 'input');
    const changed = vi.fn();
    const inputChanged = vi.fn();

    dashboard.addEventListener('change', event => {
      if (event.target === dashboard) {
        changed();
      }

      if (event.target === input) {
        inputChanged();
      }
    });

    expect(control(panel, 'move')).not.toBeNull();
    expect(control(panel, 'resize')).not.toBeNull();

    dashboard.rearrangeable = false;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(getGrip(panel, 'move').inert).toBe(true);
    expect(getGrip(panel, 'resize').inert).toBe(true);
    expect(dashboard.isCommandAvailable('--move-right', { value: 'a' })).toBe(false);
    expect(dashboard.isCommandAvailable('--increase-height', { value: 'a' })).toBe(false);
    expect(dashboard.place('a', { column: 2, row: 0, columnSpan: 2, rowSpan: 2 })).toBe(false);
    expect(dashboard.place('a', { column: 0, row: 0, columnSpan: 2, rowSpan: 3 })).toBe(false);

    await userEvent.click(input);
    await userEvent.keyboard('{End} while locked');
    await userEvent.click(requireElement(panel, 'button'));

    expect(input.value).toBe('unsaved while locked');
    expect(inputChanged).toHaveBeenCalledOnce();
    expect(panel.querySelector('input')).toBe(input);
    expect(dashboard.value).toEqual(initial);
    expect(changed).not.toHaveBeenCalled();

    dashboard.rearrangeable = true;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(control(panel, 'move')).not.toBeNull();
    expect(control(panel, 'resize')).not.toBeNull();
    expect(dashboard.isCommandAvailable('--move-right', { value: 'a' })).toBe(true);
    expect(dashboard.isCommandAvailable('--increase-height', { value: 'a' })).toBe(true);
    expect(dashboard.value).toEqual(initial);
    expect(panel.querySelector('input')).toBe(input);
    expect(changed).not.toHaveBeenCalled();
  });

  it('publishes grid-based movement on unlock without waiting for control rendering', async () => {
    const dashboard = await createDashboard();
    const panels = [...dashboard.querySelectorAll('nve-dashboard-panel')];

    dashboard.rearrangeable = false;
    await elementIsStable(dashboard);
    await Promise.all(panels.map(panel => panel.updateComplete));

    const available: boolean[] = [];
    const change = vi.fn();

    dashboard.addEventListener('command-availability-change', () => {
      available.push(dashboard.isCommandAvailable('--move-right', { value: 'a' }));
    });
    dashboard.addEventListener('change', change);
    dashboard.rearrangeable = true;

    expect(dashboard.isCommandAvailable('--move-right', { value: 'a' })).toBe(true);

    await elementIsStable(dashboard);
    await Promise.all(panels.map(panel => panel.updateComplete));

    expect(available).toEqual([true]);
    expect(dashboard.value).toEqual(initial);
    expect(change).not.toHaveBeenCalled();

    dashboard.requestUpdate();
    await elementIsStable(dashboard);

    expect(available).toEqual([true]);
  });

  it('queries and executes directional commands inside a container with no rendered geometry', async () => {
    fixture = await createFixture(html`
      <div style="display:none">
        <nve-dashboard rearrangeable .value=${initial}>
          <nve-dashboard-panel id="a"
            ><nve-dashboard-panel-header>First</nve-dashboard-panel-header></nve-dashboard-panel
          >
          <nve-dashboard-panel id="b"
            ><nve-dashboard-panel-header>Second</nve-dashboard-panel-header></nve-dashboard-panel
          >
        </nve-dashboard>
      </div>
    `);

    const dashboard = requireElement(fixture, 'nve-dashboard');
    const panels = [...dashboard.querySelectorAll('nve-dashboard-panel')];

    await elementIsStable(dashboard);
    await Promise.all(panels.map(panel => panel.updateComplete));

    const change = vi.fn();

    dashboard.addEventListener('change', change);

    expect(dashboard.isCommandAvailable('--move-right', { value: 'a' })).toBe(true);

    required(panels[0], 'Expected the first panel').dispatchEvent(
      new CommandEvent('command', { command: '--move-right' })
    );
    await elementIsStable(dashboard);

    expect(normalizeDashboardValue(dashboard.value)?.items).toEqual([
      { id: 'a', column: 2, row: 0, columnSpan: 2, rowSpan: 2 },
      { id: 'b', column: 0, row: 0, columnSpan: 2, rowSpan: 2 }
    ]);
    expect(change).toHaveBeenCalledOnce();
  });

  it('retains independent panel restrictions across a parent lock and unlock', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement<DashboardPanel>(dashboard, '#a');
    const other = requireElement<DashboardPanel>(dashboard, '#b');

    panel.moveDisabled = true;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(getGrip(panel, 'move').inert).toBe(true);
    expect(control(panel, 'resize')).not.toBeNull();

    panel.moveDisabled = false;
    panel.resizeDisabled = true;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(control(panel, 'move')).not.toBeNull();
    expect(getGrip(panel, 'resize').inert).toBe(true);
    expect(control(other, 'move')).not.toBeNull();
    expect(control(other, 'resize')).not.toBeNull();

    dashboard.rearrangeable = false;
    await elementIsStable(dashboard);
    await elementIsStable(other);

    expect(getGrip(other, 'move').inert).toBe(true);
    expect(getGrip(other, 'resize').inert).toBe(true);

    dashboard.rearrangeable = true;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(panel.resizeDisabled).toBe(true);
    expect(control(panel, 'move')).not.toBeNull();
    expect(getGrip(panel, 'resize').inert).toBe(true);
    expect(dashboard.value).toEqual(initial);
  });

  it('restores silently and preserves the supplied content identity', async () => {
    const dashboard = await createDashboard();
    const input = requireElement(dashboard, 'input');

    input.value = 'edited';

    const listener = vi.fn();

    dashboard.addEventListener('change', listener);
    const layout = dashboard.value;
    assert.isDefined(layout);
    layout.grid.tracks = 6;
    expect(dashboard.tracks).toBe(4);
    expect(
      dashboard.isCommandAvailable('--place', {
        value: 'a',
        placement: required(initial.items[0], 'Expected the first saved placement')
      })
    ).toBe(false);
    dashboard.autoSettle = false;
    expect(dashboard.tracks).toBe(4);
    dashboard.value = layout;
    await elementIsStable(dashboard);

    expect(dashboard.tracks).toBe(6);
    layout.grid.tracks = 8;
    expect(dashboard.tracks).toBe(6);
    expect(dashboard.querySelector('input')).toBe(input);
    expect(input.value).toBe('edited');
    expect(listener).not.toHaveBeenCalled();
  });

  it.each(['place', 'membership'] as const)(
    'preserves a synchronous application restore after %s changes',
    async action => {
      const dashboard = await createDashboard();
      const optimized = {
        version: 1,
        grid: { flow: 'vertical', tracks: 4 },
        items: [
          { id: 'a', column: 0, row: 0, columnSpan: 3, rowSpan: 2 },
          { id: 'b', column: 1, row: 2, columnSpan: 2, rowSpan: 2 }
        ]
      } satisfies DashboardLayout;
      const changes = vi.fn(() => {
        dashboard.value = optimized;
      });

      dashboard.addEventListener('change', changes);

      if (action === 'place') {
        dashboard.place('a', { column: 2, row: 0, columnSpan: 2, rowSpan: 2 });
      } else {
        requireElement(dashboard, 'nve-dashboard-panel').minColumnSpan = 3;
      }

      await vi.waitFor(() => expect(changes).toHaveBeenCalledOnce());
      await elementIsStable(dashboard);

      expect(dashboard.value).toEqual(optimized);
      expect(requireElement(requireShadowRoot(dashboard), '.canvas').hasAttribute('hidden')).toBe(false);
      expect(requireElement<HTMLElement>(dashboard, '#a').style.height).toBe('248px');
    }
  );

  it('finishes an application reset requested synchronously by membership reconciliation', async () => {
    const dashboard = await createDashboard();
    const changes = vi.fn(() => {
      dashboard.value = undefined;
    });

    dashboard.addEventListener('change', changes);
    requireElement(dashboard, 'nve-dashboard-panel').minColumnSpan = 3;
    await vi.waitFor(() => expect(changes).toHaveBeenCalledOnce());
    await elementIsStable(dashboard);

    expect(normalizeDashboardValue(dashboard.value)?.items).toEqual([
      { id: 'a', column: 0, row: 0, columnSpan: 3, rowSpan: 1 },
      { id: 'b', column: 3, row: 0, columnSpan: 1, rowSpan: 1 }
    ]);
    expect(requireElement(requireShadowRoot(dashboard), '.canvas').hasAttribute('hidden')).toBe(false);
  });

  it('reflects autoSettle in both directions and silently normalizes when its attribute enables it', async () => {
    const dashboard = await createDashboard();
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);
    dashboard.autoSettle = false;
    await elementIsStable(dashboard);

    expect(dashboard.hasAttribute('autosettle')).toBe(false);

    const sparse = {
      version: 1,
      grid: { flow: 'vertical', tracks: 4 },
      items: [
        { id: 'a', column: 0, row: 3, columnSpan: 2, rowSpan: 2 },
        { id: 'b', column: 2, row: 0, columnSpan: 2, rowSpan: 2 }
      ]
    } satisfies DashboardLayout;

    dashboard.value = sparse;
    await elementIsStable(dashboard);

    expect(dashboard.value).toEqual(sparse);

    dashboard.setAttribute('autosettle', '');

    expect(dashboard.autoSettle).toBe(true);
    expect(dashboard.value).toEqual(initial);

    await elementIsStable(dashboard);

    dashboard.removeAttribute('autosettle');

    expect(dashboard.autoSettle).toBe(false);
    expect(dashboard.value).toEqual(initial);

    dashboard.autoSettle = true;
    await elementIsStable(dashboard);

    expect(dashboard.hasAttribute('autosettle')).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it.each(['left', 'top'] as const)('resizes the %s edge without enabling arbitrary placement movement', async edge => {
    const dashboard = await createDashboard();

    dashboard.autoSettle = false;
    dashboard.value = {
      version: 1,
      grid: { flow: 'vertical', tracks: 4 },
      items: [
        { id: 'a', column: 1, row: 1, columnSpan: 2, rowSpan: 2 },
        { id: 'b', column: 3, row: 0, columnSpan: 1, rowSpan: 2 }
      ]
    };
    await elementIsStable(dashboard);

    const panel = requireElement<DashboardPanel>(dashboard, '#a');

    await elementIsStable(panel);

    panel.moveDisabled = true;
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    const zone = requireElement<HTMLElement>(requireShadowRoot(panel), `[data-dashboard-edge="${edge}"]`);
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);
    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});

    const sample = (type: string, x: number, y: number) =>
      new PointerEvent(type, {
        pointerType: 'mouse',
        clientX: x,
        clientY: y,
        pointerId: 5,
        isPrimary: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
        composed: true,
        cancelable: true
      });

    zone.dispatchEvent(sample('pointerdown', 200, 200));
    dashboard.dispatchEvent(sample('pointerup', edge === 'left' ? 46 : 200, edge === 'top' ? 72 : 200));
    await elementIsStable(dashboard);

    const expected =
      edge === 'left'
        ? { column: 0, row: 1, columnSpan: 3, rowSpan: 2 }
        : { column: 1, row: 0, columnSpan: 2, rowSpan: 3 };

    expect(normalizeDashboardValue(dashboard.value)?.items[0]).toEqual({ id: 'a', ...expected });
    expect(changes).toHaveBeenCalledOnce();
    expect(requireShadowRoot(panel).activeElement).toBe(control(panel, 'resize'));

    expect(dashboard.place('a', { ...expected, column: expected.column + 1 })).toBe(false);
    expect(
      dashboard.isCommandAvailable('--place', { value: 'a', placement: { ...expected, column: expected.column + 1 } })
    ).toBe(false);
  });

  it('reflects guide visibility without changing the saved layout or arrangement permissions', async () => {
    const dashboard = await createDashboard();
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);

    expect(dashboard.guides).toBe('auto');
    expect(dashboard.getAttribute('guides')).toBe('auto');

    dashboard.guides = 'visible';
    await elementIsStable(dashboard);

    expect(dashboard.getAttribute('guides')).toBe('visible');

    dashboard.setAttribute('guides', 'hidden');

    expect(dashboard.guides).toBe('hidden');

    await elementIsStable(dashboard);

    expect(dashboard.value).toEqual(initial);
    expect(dashboard.rearrangeable).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it('updates guide diameter, color, and pitch through CSS without component updates', async () => {
    const dashboard = await createDashboard();

    dashboard.guides = 'visible';
    await elementIsStable(dashboard);

    const canvas = requireElement<HTMLElement>(requireShadowRoot(dashboard), '.canvas');
    const defaults = getComputedStyle(canvas);

    expect(defaults.backgroundImage).toContain('4px');

    const initialPitch = defaults.backgroundSize;
    const muted = getComputedStyle(dashboard).getPropertyValue('--nve-ref-border-color-muted').trim();

    expect(getComputedStyle(dashboard).getPropertyValue('--guide-color').trim()).toBe(muted);

    const updates = vi.spyOn(dashboard, 'requestUpdate');

    dashboard.style.setProperty('--guide-size', '12px');
    dashboard.style.setProperty('--guide-color', 'rgb(1, 2, 3)');
    dashboard.style.setProperty('--gap', '0px');

    const customized = getComputedStyle(canvas);

    expect(customized.backgroundImage).toContain('6px');
    expect(customized.backgroundImage).toContain('rgb(1, 2, 3)');
    expect(customized.backgroundSize).not.toBe(initialPitch);
    expect(updates).not.toHaveBeenCalled();
  });

  it.each(['move', 'resize'])(
    'keeps pointer %s focus while restoring the custom cue on keyboard input and fresh focus',
    async action => {
      const dashboard = await createDashboard();
      const panel = requireElement(dashboard, 'nve-dashboard-panel');
      const input = requireElement(panel, 'input');
      const handle = control(panel, action);
      const grip = required(handle.parentElement, 'Expected a handle parent');

      input.focus();
      vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
      handle.dispatchEvent(pointer('pointerdown', 50, 50));

      expect(requireShadowRoot(panel).activeElement).toBe(handle);
      expect(handle.hasAttribute('data-pointer-focus')).toBe(true);
      expect(getComputedStyle(grip, '::before').content).toBe('none');

      dashboard.dispatchEvent(pointer('pointerup', 50, 50));
      await elementIsStable(dashboard);

      expect(handle.hasAttribute('data-pointer-focus')).toBe(true);

      key(handle, 'ArrowDown');
      await elementIsStable(dashboard);

      expect(handle.hasAttribute('data-pointer-focus')).toBe(false);

      handle.dispatchEvent(pointer('pointerdown', 50, 50));
      dashboard.dispatchEvent(pointer('pointerup', 50, 50));
      input.focus();

      expect(handle.hasAttribute('data-pointer-focus')).toBe(false);

      handle.focus();

      expect(handle.hasAttribute('data-pointer-focus')).toBe(false);
    }
  );

  it('clears pointer focus paint when a panel disconnects and returns with the same controls', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'resize');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointerup', 50, 50));

    expect(handle.hasAttribute('data-pointer-focus')).toBe(true);

    panel.remove();

    expect(handle.hasAttribute('data-pointer-focus')).toBe(false);

    dashboard.append(panel);
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(control(panel, 'resize')).toBe(handle);
    expect(handle.hasAttribute('data-pointer-focus')).toBe(false);
  });

  it.each(['move', 'resize'])(
    'keeps %s focus fill and foreground after pointer release until actual blur',
    async action => {
      const dashboard = await createDashboard();
      const panel = requireElement(dashboard, 'nve-dashboard-panel');
      const input = requireElement(panel, 'input');
      const handle = control(panel, action);
      const surface = requireElement<HTMLElement>(requireShadowRoot(handle), '[interaction-state]');

      input.focus();

      const initialBackground = getComputedStyle(surface).backgroundImage;
      const initialColor = getComputedStyle(handle).getPropertyValue('--color');
      const initialSize = {
        width: handle.getBoundingClientRect().width,
        height: handle.getBoundingClientRect().height
      };
      const changes = vi.fn();

      dashboard.addEventListener('change', changes);
      vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
      handle.dispatchEvent(pointer('pointerdown', 50, 50));
      dashboard.dispatchEvent(pointer('pointerup', 50, 50));
      await elementIsStable(dashboard);

      const focusedBackground = getComputedStyle(surface).backgroundImage;

      expect(focusedBackground).not.toBe(initialBackground);
      expect(getComputedStyle(handle).getPropertyValue('--color')).toBe(
        getComputedStyle(handle).getPropertyValue('--nve-sys-interaction-selected-color')
      );
      expect(handle.matches(':state(pressed)')).toBe(false);

      key(handle, 'Enter');
      await elementIsStable(dashboard);

      expect(getComputedStyle(surface).backgroundImage).toBe(focusedBackground);
      expect(handle.matches(':state(pressed)')).toBe(false);
      expect({ width: handle.getBoundingClientRect().width, height: handle.getBoundingClientRect().height }).toEqual(
        initialSize
      );

      input.focus();

      expect(getComputedStyle(surface).backgroundImage).toBe(initialBackground);
      expect(getComputedStyle(handle).getPropertyValue('--color')).toBe(initialColor);
      expect(changes).not.toHaveBeenCalled();
    }
  );

  it('matches elliptical panel corners in the pointer ghost without changing body height', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    panel.style.setProperty('--border-radius', '12px 8px 20px 4px / 5px 15px 9px 2px');

    const body = requireElement<HTMLElement>(requireShadowRoot(panel), '.body');
    const before = body.getBoundingClientRect();
    const handle = control(panel, 'move');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 360, 50));
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    const ghost = requireElement(requireShadowRoot(dashboard), 'nve-ghost');
    const actual = getComputedStyle(ghost);
    const expected = getComputedStyle(requireElement(requireShadowRoot(panel), '[internal-host]'));

    expect(actual.borderTopLeftRadius).toBe(expected.borderTopLeftRadius);
    expect(actual.borderTopRightRadius).toBe(expected.borderTopRightRadius);
    expect(actual.borderBottomRightRadius).toBe(expected.borderBottomRightRadius);
    expect(actual.borderBottomLeftRadius).toBe(expected.borderBottomLeftRadius);
    expect(body.getBoundingClientRect().height).toBe(before.height);
    expect(requireElement(requireShadowRoot(dashboard), '.canvas').hasAttribute('data-arranging')).toBe(true);

    key(handle, 'Escape');
    await elementIsStable(dashboard);

    expect(requireElement(requireShadowRoot(dashboard), '.canvas').hasAttribute('data-arranging')).toBe(false);
  });

  it('commits a command once and leaves no-op commands silent', async () => {
    const dashboard = await createDashboard();
    const listener = vi.fn();

    dashboard.addEventListener('change', listener);

    expect(dashboard.place('a', { column: 2, row: 0, columnSpan: 2, rowSpan: 2 })).toBe(true);

    expect(dashboard.place('a', { column: 2, row: 0, columnSpan: 2, rowSpan: 2 })).toBe(false);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('keeps normalized growth-axis requests unavailable and silent when the complete arrangement is unchanged', async () => {
    const dashboard = await createDashboard();
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);

    const placement = { column: 0, row: 999998, columnSpan: 2, rowSpan: 2 };

    expect(dashboard.isCommandAvailable('--place', { value: 'a', placement })).toBe(false);
    expect(dashboard.place('a', placement)).toBe(false);
    expect(dashboard.value).toEqual(initial);
    expect(changes).not.toHaveBeenCalled();
  });

  it('compares pending canonical constraint changes with the committed value when querying commands', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement<DashboardPanel>(dashboard, '#a');
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);
    panel.minColumnSpan = 3;

    const placement = { column: 0, row: 0, columnSpan: 3, rowSpan: 2 };

    expect(dashboard.isCommandAvailable('--place', { value: 'a', placement })).toBe(true);

    expect(dashboard.place('a', placement)).toBe(true);
    await elementIsStable(dashboard);

    expect(changes).toHaveBeenCalledOnce();
  });

  it.each(['inset', 'flat', 'full'] as const)(
    'propagates %s container framing without changing arrangement',
    async container => {
      const dashboard = await createDashboard();
      const changed = vi.fn();

      dashboard.addEventListener('change', changed);

      const panel = requireElement(dashboard, 'nve-dashboard-panel');
      const radius = getComputedStyle(panel).borderTopLeftRadius;

      dashboard.container = container;
      await elementIsStable(dashboard);

      expect(panel.getAttribute('container')).toBe(container);
      expect(getComputedStyle(panel).borderTopLeftRadius).toBe(container === 'inset' ? radius : '0px');
      expect(getComputedStyle(panel).boxShadow === 'none').toBe(container !== 'inset');
      expect(dashboard.value).toEqual(initial);
      expect(changed).not.toHaveBeenCalled();

      dashboard.container = undefined;
      await elementIsStable(dashboard);

      expect(panel.hasAttribute('container')).toBe(false);
    }
  );

  it('commits repeated arrow actions once each and leaves Enter, Escape, Space and focus movement silent', async () => {
    const dashboard = await createDashboard();
    const handle = control(requireElement(dashboard, 'nve-dashboard-panel'), 'resize');
    const changed = vi.fn();

    dashboard.addEventListener('change', changed);
    key(handle, 'ArrowDown');
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', repeat: true, bubbles: true, composed: true, cancelable: true })
    );

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.rowSpan).toBe(4);
    expect(changed).toHaveBeenCalledTimes(2);

    key(handle, 'Enter');
    key(handle, 'Escape');
    key(handle, ' ');
    requireElement(dashboard, 'input').focus();

    expect(changed).toHaveBeenCalledTimes(2);
    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).toBeNull();
  });

  it('does not accumulate invalid keyboard steps at a grid boundary', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'move');

    key(handle, 'ArrowLeft');
    key(handle, 'ArrowRight');
    key(handle, 'Enter');
    await elementIsStable(dashboard);

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.column).toBe(2);
  });

  it('reflects property restrictions without reverting an accepted keyboard placement', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'move');

    key(handle, 'ArrowRight');

    const accepted = dashboard.value;

    panel.moveDisabled = true;
    await elementIsStable(panel);
    await elementIsStable(dashboard);

    expect(dashboard.value).toEqual(accepted);
    expect(getGrip(panel, 'move').inert).toBe(true);
  });

  it('uses only title content for the default panel name and refreshes text changes', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    expect(panel._internals.ariaLabel).toBe('First');

    const header = requireElement(panel, 'nve-dashboard-panel-header');
    required(header.firstChild, 'Expected header title text').textContent = 'Changed';
    await vi.waitFor(() => expect(panel._internals.ariaLabel).toBe('Changed'));
  });

  it('refreshes the panel name when header decoration changes slots without cancelling a pointer preview', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const header = requireElement(panel, 'nve-dashboard-panel-header');
    const decoration = document.createElement('span');

    decoration.slot = 'prefix';
    decoration.textContent = ' Badge';
    header.append(decoration);
    await elementIsStable(dashboard);

    expect(panel._internals.ariaLabel).toBe('First');

    const handle = control(panel, 'move');
    const changes = vi.fn();

    dashboard.addEventListener('change', changes);
    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 360, 50));
    await elementIsStable(dashboard);

    const canvas = requireElement(requireShadowRoot(dashboard), '.canvas');

    expect(canvas.hasAttribute('data-arranging')).toBe(true);

    decoration.slot = '';
    await vi.waitFor(() => expect(panel._internals.ariaLabel).toBe('First Badge'));

    expect(canvas.hasAttribute('data-arranging')).toBe(true);

    decoration.slot = 'suffix';
    await vi.waitFor(() => expect(panel._internals.ariaLabel).toBe('First'));

    expect(canvas.hasAttribute('data-arranging')).toBe(true);

    const content = document.createElement('span');

    panel.append(content);
    content.textContent = 'Application status';
    content.id = 'application-status';
    content.slot = 'application-status';
    await elementIsStable(dashboard);

    expect(panel._internals.ariaLabel).toBe('First');
    expect(canvas.hasAttribute('data-arranging')).toBe(true);
    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).not.toBeNull();
    expect(dashboard.value).toEqual(initial);
    expect(changes).not.toHaveBeenCalled();

    key(handle, 'Escape');
    await elementIsStable(dashboard);

    expect(canvas.hasAttribute('data-arranging')).toBe(false);
    expect(dashboard.value).toEqual(initial);
  });

  it('resumes names, measurement and one command commit after repeated reconnection', async () => {
    const dashboard = await createDashboard();

    dashboard.id = 'reconnected-dashboard';

    const parent = required(dashboard.parentElement, 'Expected a dashboard parent');
    const panel = requireElement<DashboardPanel>(dashboard, '#a');
    const header = requireElement(panel, 'nve-dashboard-panel-header');
    const input = requireElement(panel, 'input');

    input.value = 'Retained draft';

    const invoker = Object.assign(document.createElement('nve-button'), { value: 'a' });

    invoker.setAttribute('commandfor', dashboard.id);
    invoker.textContent = 'Move panel';
    parent.prepend(invoker);
    await elementIsStable(invoker);

    const changed = vi.fn();

    dashboard.addEventListener('change', event => {
      if (event.target === dashboard) {
        changed();
      }
    });

    for (const [index, command] of ['--move-right', '--move-left'].entries()) {
      const saved = dashboard.value;
      const previousWidth = panel.getBoundingClientRect().width;

      dashboard.remove();
      dashboard.style.width = `${568 - index * 40}px`;
      parent.append(dashboard);
      await elementIsStable(dashboard);

      required(header.firstChild, 'Expected header title text').textContent = `Reconnected ${index}`;
      await vi.waitFor(() => expect(panel._internals.ariaLabel).toBe(`Reconnected ${index}`));
      await vi.waitFor(() => expect(panel.getBoundingClientRect().width).toBeLessThan(previousWidth - 10));

      expect(dashboard.value).toEqual(saved);
      expect(dashboard.isCommandAvailable(command, { value: 'a' })).toBe(true);

      invoker.setAttribute('command', command);
      await userEvent.click(invoker);
      await elementIsStable(dashboard);

      expect(normalizeDashboardValue(dashboard.value)?.items.find(item => item.id === 'a')?.column).toBe(
        index === 0 ? 2 : 0
      );
      expect(changed).toHaveBeenCalledTimes(index + 1);
      expect(panel.querySelector('input')).toBe(input);
      expect(input.value).toBe('Retained draft');
    }
  });

  it('keeps a horizontal canvas no wider than its viewport when one panel fits', async () => {
    const dashboard = await createDashboard();

    dashboard.value = {
      version: 1,
      grid: { flow: 'horizontal', tracks: 4 },
      items: [{ id: 'a', column: 0, row: 0, columnSpan: 1, rowSpan: 1 }]
    };
    requireElement(dashboard, '#b').remove();
    await elementIsStable(dashboard);

    const viewport = requireElement<HTMLElement>(requireShadowRoot(dashboard), '.viewport');

    await vi.waitFor(() => expect(viewport.scrollWidth).toBe(viewport.clientWidth));
  });

  it('respects an application restore triggered while focusing a pointer handle', async () => {
    const dashboard = await createDashboard();

    dashboard.autoSettle = false;
    await elementIsStable(dashboard);

    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'move');
    const restored = {
      version: 1,
      grid: { flow: 'vertical', tracks: 4 },
      items: [
        { id: 'a', column: 0, row: 3, columnSpan: 2, rowSpan: 2 },
        { id: 'b', column: 2, row: 0, columnSpan: 2, rowSpan: 2 }
      ]
    } satisfies DashboardLayout;

    const change = vi.fn();

    expect(restored).not.toBe(initial);
    dashboard.addEventListener('change', change);
    dashboard.addEventListener(
      'focusin',
      () => {
        dashboard.value = restored;
      },
      { once: true }
    );
    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 50, 190));
    dashboard.dispatchEvent(pointer('pointerup', 50, 190));
    await elementIsStable(dashboard);

    expect(dashboard.value).toEqual(restored);
    expect(change).not.toHaveBeenCalled();
    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).toBeNull();
  });

  it('consumes the final pointer release sample', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'move');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 190, 50));
    dashboard.dispatchEvent(pointer('pointerup', 360, 50));

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.column).toBe(2);
  });

  it('keeps clicks idle after a canceled pointer gesture', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'move');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 50, 190));
    dashboard.dispatchEvent(pointer('pointercancel', 50, 190));
    handle.click();
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).toBeNull();
    expect(dashboard.value).toEqual(initial);
  });

  it('places a re-added panel in free cells without moving existing occupants', async () => {
    const dashboard = await createDashboard();
    const first = requireElement(dashboard, 'nve-dashboard-panel');

    first.remove();
    await elementIsStable(dashboard);

    dashboard.place('b', { column: 0, row: 0, columnSpan: 2, rowSpan: 2 });
    dashboard.prepend(first);
    await elementIsStable(dashboard);

    expect(normalizeDashboardValue(dashboard.value)?.items.find(item => item.id === 'b')?.column).toBe(0);
    expect(normalizeDashboardValue(dashboard.value)?.items.find(item => item.id === 'a')?.column).toBe(2);
  });

  it('rejects incompatible track changes without mutating a committed placement', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    panel.minColumnSpan = 2;
    await elementIsStable(panel);
    await elementIsStable(dashboard);

    const handle = control(panel, 'move');

    key(handle, 'ArrowRight');

    const before = dashboard.value;

    expect(() => {
      dashboard.tracks = 1;
    }).toThrow(RangeError);
    expect(dashboard.value).toEqual(before);

    key(handle, 'Enter');

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.column).toBe(2);
  });

  it('rejects a flow change that cannot fit current minimum row spans', async () => {
    const dashboard = await createDashboard();

    requireElement(dashboard, 'nve-dashboard-panel').minRowSpan = 5;
    await elementIsStable(requireElement(dashboard, 'nve-dashboard-panel'));
    await elementIsStable(dashboard);

    const before = dashboard.value;

    expect(() => {
      dashboard.flow = 'horizontal';
    }).toThrow(RangeError);
    expect(dashboard.value).toEqual(before);
    expect(dashboard.flow).toBe('vertical');
  });

  it('rejects invalid grid settings without changing the arrangement', async () => {
    const dashboard = await createDashboard();
    const before = dashboard.value;

    expect(() => {
      dashboard.flow = 'diagonal' as unknown as 'vertical';
    }).toThrow(TypeError);

    for (const tracks of [0, 1.5, 1_000_001]) {
      expect(() => {
        dashboard.tracks = tracks;
      }).toThrow(TypeError);
    }

    expect(dashboard.value).toEqual(before);
  });

  it('keeps repeated grid and autoSettle assignments silent', async () => {
    const dashboard = await createDashboard();
    const before = dashboard.value;
    const changed = vi.fn();

    dashboard.addEventListener('change', changed);
    dashboard.flow = 'vertical';
    dashboard.tracks = 4;
    dashboard.autoSettle = true;
    await elementIsStable(dashboard);

    expect(dashboard.value).toEqual(before);
    expect(changed).not.toHaveBeenCalled();
  });

  it('falls back to default labels and placement announcements for omitted translations', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    dashboard.i18n = {};
    await elementIsStable(dashboard);

    expect(control(panel, 'move').getAttribute('aria-label')).toBe('move');
    expect(control(panel, 'resize').getAttribute('aria-label')).toBe('resize');

    control(panel, 'move').focus();
    await userEvent.keyboard('{ArrowRight}');
    await elementIsStable(dashboard);

    expect(requireElement(requireShadowRoot(dashboard), '.announcement').textContent.trim()).toBe(
      'First: column 3, row 1, column span 2, row span 2'
    );
  });

  it('reports commands unavailable when no target context is supplied', async () => {
    const dashboard = await createDashboard();

    expect(dashboard.isCommandAvailable('--move-right')).toBe(false);
  });

  it('allocates resize chrome outside authored footer and body hit targets', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    await vi.waitFor(() =>
      expect(control(panel, 'resize').getBoundingClientRect().right).toBeCloseTo(
        panel.getBoundingClientRect().right - 1,
        0
      )
    );

    dashboard.dir = 'rtl';
    await elementIsStable(dashboard);

    expect(control(panel, 'resize').getBoundingClientRect().left).toBeCloseTo(
      panel.getBoundingClientRect().left + 1,
      0
    );

    dashboard.dir = 'ltr';
    await elementIsStable(dashboard);

    const footer = globalThis.document.createElement('nve-dashboard-panel-footer');
    const button = globalThis.document.createElement('button');

    button.textContent = 'Save';
    button.style.marginInlineStart = 'auto';
    footer.append(button);
    panel.append(footer);
    await elementIsStable(footer);
    await elementIsStable(panel);
    await elementIsStable(dashboard);

    const buttonBox = button.getBoundingClientRect();
    const resizeBox = control(panel, 'resize').getBoundingClientRect();

    expect(resizeBox.right).toBeCloseTo(panel.getBoundingClientRect().right - 1, 0);
    expect(buttonBox.right).toBeLessThanOrEqual(resizeBox.left);

    dashboard.dir = 'rtl';
    await elementIsStable(dashboard);

    const rtlResize = control(panel, 'resize').getBoundingClientRect();

    expect(rtlResize.left).toBeCloseTo(panel.getBoundingClientRect().left + 1, 0);

    expect(requireElement(requireShadowRoot(panel), '.body').getBoundingClientRect().bottom).toBeLessThanOrEqual(
      resizeBox.top
    );
  });

  it('announces one canonical reconciliation when panel span constraints change', async () => {
    const dashboard = await createDashboard();
    const changed = vi.fn();

    dashboard.addEventListener('change', changed);

    const panel = requireElement(dashboard, 'nve-dashboard-panel');

    panel.minColumnSpan = 3;
    await elementIsStable(panel);
    await elementIsStable(dashboard);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.columnSpan).toBe(3);

    await elementIsStable(dashboard);

    expect(changed).toHaveBeenCalledOnce();
  });

  it.each(['accepted', 'blocked'] as const)(
    'reveals the focused control for %s keyboard intent without repeating during rendering',
    async intent => {
      const dashboard = await createDashboard();
      const panel = requireElement(dashboard, 'nve-dashboard-panel');

      panel.minRowSpan = 2;
      await elementIsStable(panel);
      await elementIsStable(dashboard);

      const handle = control(requireElement(dashboard, 'nve-dashboard-panel'), 'resize');

      handle.focus();

      const viewport = requireElement<HTMLElement>(requireShadowRoot(dashboard), '.viewport');
      const scroll = vi.spyOn(viewport, 'scrollBy').mockImplementation(() => {});
      const changes = vi.fn();

      dashboard.addEventListener('change', changes);
      key(handle, intent === 'accepted' ? 'ArrowDown' : 'ArrowUp');

      expect(changes).toHaveBeenCalledTimes(intent === 'accepted' ? 1 : 0);

      await elementIsStable(dashboard);

      expect(scroll).toHaveBeenCalledOnce();

      dashboard.requestUpdate();
      await elementIsStable(dashboard);

      expect(scroll).toHaveBeenCalledOnce();
    }
  );

  it.each(['focus', 'restore', 'pointer', 'disconnect'] as const)(
    'preserves synchronous application %s authority before keyboard reveal',
    async authority => {
      const dashboard = await createDashboard();
      const handle = control(requireElement(dashboard, 'nve-dashboard-panel'), 'resize');

      handle.focus();

      const viewport = requireElement<HTMLElement>(requireShadowRoot(dashboard), '.viewport');
      const scroll = vi.spyOn(viewport, 'scrollBy').mockImplementation(() => {});

      vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
      dashboard.addEventListener(
        'change',
        () => {
          if (authority === 'focus') {
            requireElement(dashboard, 'input').focus();
          }

          if (authority === 'restore') {
            dashboard.value = initial;
          }

          if (authority === 'pointer') {
            handle.dispatchEvent(pointer('pointerdown', 50, 50));
          }

          if (authority === 'disconnect') {
            dashboard.remove();
          }
        },
        { once: true }
      );
      key(handle, 'ArrowDown');
      await elementIsStable(dashboard);

      expect(scroll).not.toHaveBeenCalled();
    }
  );

  it('announces changed command availability on silent restoration without notification loops', async () => {
    const dashboard = await createDashboard();
    const context = { value: 'a', placement: { column: 0, row: 0, columnSpan: 2, rowSpan: 2 } };

    expect(dashboard.isCommandAvailable('--place', context)).toBe(false);

    const availability = vi.fn();
    const changed = vi.fn();

    dashboard.addEventListener('command-availability-change', availability);
    dashboard.addEventListener('change', changed);

    const restored = required(normalizeDashboardValue(initial), 'Expected a valid initial dashboard layout');

    dashboard.value = {
      ...restored,
      items: restored.items.map(item => ({ ...item, column: item.id === 'a' ? 2 : 0 }))
    };
    await elementIsStable(dashboard);

    expect(dashboard.isCommandAvailable('--place', context)).toBe(true);
    expect(availability).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();

    dashboard.value = dashboard.value;
    await elementIsStable(dashboard);

    expect(availability).toHaveBeenCalledOnce();
  });

  it('keeps a plain pointer tap idle with no preview or arrangement change', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const handle = control(panel, 'resize');
    const changed = vi.fn();

    dashboard.addEventListener('change', changed);
    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    await elementIsStable(dashboard);

    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).toBeNull();

    dashboard.dispatchEvent(pointer('pointerup', 50, 50));
    handle.click();
    await elementIsStable(dashboard);
    await elementIsStable(panel);

    expect(dashboard.value).toEqual(initial);
    expect(changed).not.toHaveBeenCalled();
    expect(requireShadowRoot(dashboard).querySelector('nve-ghost')).toBeNull();
    expect(requireElement(requireShadowRoot(dashboard), '.canvas').hasAttribute('data-arranging')).toBe(false);
    expect(requireShadowRoot(panel).activeElement).toBe(handle);
  });

  it('rejects a stale preview when another panel needs constraint reconciliation before release', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const other = required(dashboard.querySelectorAll('nve-dashboard-panel')[1], 'Expected the second panel');
    const handle = control(panel, 'move');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 50, 190));
    await elementIsStable(dashboard);

    other.minColumnSpan = 3;
    dashboard.dispatchEvent(pointer('pointerup', 50, 190));

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.row).toBe(0);

    await elementIsStable(other);
    await elementIsStable(dashboard);

    expect(normalizeDashboardValue(dashboard.value)?.items[0]?.row).toBe(0);
    expect(normalizeDashboardValue(dashboard.value)?.items[1]?.columnSpan).toBe(3);
  });

  it('does not commit fresh geometry that differs from the displayed preview after a membership change', async () => {
    const dashboard = await createDashboard();
    const panel = requireElement(dashboard, 'nve-dashboard-panel');
    const other = required(dashboard.querySelectorAll('nve-dashboard-panel')[1], 'Expected the second panel');
    const handle = control(panel, 'move');

    vi.spyOn(dashboard, 'setPointerCapture').mockImplementation(() => {});
    handle.dispatchEvent(pointer('pointerdown', 50, 50));
    dashboard.dispatchEvent(pointer('pointermove', 360, 50));
    await elementIsStable(dashboard);

    other.hidden = true;
    dashboard.dispatchEvent(pointer('pointerup', 360, 50));

    expect(dashboard.value).toEqual(initial);
  });
});
