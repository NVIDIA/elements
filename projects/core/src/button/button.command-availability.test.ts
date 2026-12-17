// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFixture, elementIsStable, emulateClick, removeFixture } from '@internals/testing';
import type { Button } from './button.js';
import type { IconButton } from '../icon-button/icon-button.js';
import type { MenuItem } from '../menu/menu-item.js';
import type { DashboardLayout } from '../dashboard/dashboard.types.js';

import './define.js';
import '../icon-button/define.js';
import '../menu/define.js';
import '../workspace/define.js';
import '../dashboard/define.js';

type Invoker = Button | IconButton | MenuItem;

describe('command availability integration', () => {
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    if (fixture) removeFixture(fixture);
    fixture = undefined;
    vi.restoreAllMocks();
  });

  async function assertWorkspaceControl(tag: string) {
    fixture = await createFixture(html`
        <nve-button command="--request-close" commandfor="availability-panel" command-unavailable="disabled">Close</nve-button>
        <nve-icon-button command="--request-close" commandfor="availability-panel" command-unavailable="disabled" icon-name="cancel" aria-label="Close"></nve-icon-button>
        <nve-menu><nve-menu-item command="--request-close" commandfor="availability-panel" command-unavailable="disabled">Close</nve-menu-item></nve-menu>
        <nve-workspace style="width:600px;height:300px">
          <nve-workspace-panel id="availability-panel">Activity</nve-workspace-panel>
        </nve-workspace>
      `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const panel = fixture.querySelector('nve-workspace-panel')!;
    const invoker = fixture.querySelector<Invoker>(tag)!;
    await elementIsStable(workspace);
    expect(invoker.commandForElement).toBe(panel);
    expect(panel.isCommandAvailable('--request-close')).toBe(false);
    await vi.waitFor(() => expect(invoker.disabled).toBe(true));
    await elementIsStable(invoker);

    expect(invoker.hasAttribute('disabled')).toBe(false);
    expect(invoker._internals.ariaDisabled).toBe('true');
    expect(invoker._internals.states.has('disabled')).toBe(true);
    expect(invoker.tabIndex).toBe(-1);
    const commands = vi.fn();
    panel.addEventListener('command', commands);
    await emulateClick(invoker);
    expect(commands).not.toHaveBeenCalled();

    workspace.closable = true;
    await elementIsStable(workspace);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));
    await elementIsStable(invoker);
    expect(invoker._internals.ariaDisabled).toBe('false');
    expect(invoker._internals.states.has('disabled')).toBe(false);
    expect(invoker.tabIndex).toBe(0);

    await emulateClick(invoker);
    expect(commands).toHaveBeenCalledOnce();
    await elementIsStable(workspace);
    await vi.waitFor(() => expect(invoker.disabled).toBe(true));
    expect(panel.isCommandAvailable('--open')).toBe(true);
  }

  it('updates button semantics and dispatch through a workspace panel target', async () => {
    await assertWorkspaceControl('nve-button');
  });

  it('updates icon button semantics and dispatch through a workspace panel target', async () => {
    await assertWorkspaceControl('nve-icon-button');
  });

  it('updates menu item semantics and dispatch through a workspace panel target', async () => {
    await assertWorkspaceControl('nve-menu-item');
  });

  async function assertHiddenWorkspaceControl(tag: string) {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="hidden-panel" command-unavailable="hidden">Close</nve-button>
      <nve-icon-button command="--close" commandfor="hidden-panel" command-unavailable="hidden" icon-name="cancel" aria-label="Close"></nve-icon-button>
      <nve-menu><nve-menu-item command="--close" commandfor="hidden-panel" command-unavailable="hidden">Close</nve-menu-item></nve-menu>
      <nve-workspace style="width:600px;height:300px">
        <nve-workspace-panel id="hidden-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const invoker = fixture.querySelector<Invoker>(tag)!;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
    expect(invoker.hidden).toBe(false);
    expect(invoker.hasAttribute('hidden')).toBe(false);
    expect(invoker._internals.states.has('command-hidden')).toBe(true);
    expect(invoker._internals.states.has('disabled')).toBe(false);
    expect(getComputedStyle(invoker).display).toBe('none');
    expect(invoker.checkVisibility()).toBe(false);

    workspace.closable = true;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker._internals.states.has('command-hidden')).toBe(false);
    expect(getComputedStyle(invoker).display).not.toBe('none');
    expect(invoker.checkVisibility()).toBe(true);
    expect(invoker.disabled).toBe(false);
    expect(invoker.hasAttribute('hidden')).toBe(false);
  }

  it('hides and restores a button without changing its hidden or disabled properties', async () => {
    await assertHiddenWorkspaceControl('nve-button');
  });

  it('hides and restores an icon button without changing its hidden or disabled properties', async () => {
    await assertHiddenWorkspaceControl('nve-icon-button');
  });

  it('hides and restores a menu item without changing its hidden or disabled properties', async () => {
    await assertHiddenWorkspaceControl('nve-menu-item');
  });

  it('switches unavailable presentation modes and clears derived effects when removed', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="presentation-panel" command-unavailable="disabled">Close</nve-button>
      <nve-workspace style="width:600px;height:300px">
        <nve-workspace-panel id="presentation-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    expect(getComputedStyle(invoker).display).not.toBe('none');

    invoker.commandUnavailable = 'hidden';
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
    expect(invoker._internals.states.has('disabled')).toBe(false);
    expect(invoker._internals.states.has('command-hidden')).toBe(true);
    expect(getComputedStyle(invoker).display).toBe('none');

    invoker.commandUnavailable = 'disabled';
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    expect(invoker._internals.states.has('command-hidden')).toBe(false);
    expect(getComputedStyle(invoker).display).not.toBe('none');

    invoker.commandUnavailable = 'hidden';
    await elementIsStable(invoker);
    invoker.removeAttribute('command-unavailable');
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
    expect(invoker._internals.states.has('command-hidden')).toBe(false);
    expect(getComputedStyle(invoker).display).not.toBe('none');
  });

  it('preserves application hidden and until-found attributes through availability and mode changes', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="authored-hidden-panel" command-unavailable="hidden" hidden>Close</nve-button>
      <nve-workspace style="width:600px;height:300px">
        <nve-workspace-panel id="authored-hidden-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.getAttribute('hidden')).toBe('');

    workspace.closable = true;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.getAttribute('hidden')).toBe('');
    expect(getComputedStyle(invoker).display).toBe('none');

    invoker.setAttribute('hidden', 'until-found');
    workspace.closable = false;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    invoker.commandUnavailable = 'disabled';
    await elementIsStable(invoker);
    expect(invoker.getAttribute('hidden')).toBe('until-found');
    invoker.removeAttribute('command-unavailable');
    await elementIsStable(invoker);
    expect(invoker.getAttribute('hidden')).toBe('until-found');
    expect(getComputedStyle(invoker).display).toBe('none');
  });

  it('does not hide or subscribe to a target without availability support', async () => {
    fixture = await createFixture(html`
      <nve-button command="--run" command-unavailable="hidden">Run</nve-button>
      <div id="unqueried-target"></div>
    `);
    const invoker = fixture.querySelector('nve-button')!;
    const target = fixture.querySelector<HTMLElement>('#unqueried-target')!;
    const subscribe = vi.spyOn(target, 'addEventListener');
    invoker.commandForElement = target;
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
    expect(invoker._internals.states.has('command-hidden')).toBe(false);
    expect(getComputedStyle(invoker).display).not.toBe('none');
    expect(subscribe.mock.calls.some(([type]) => type === 'command-availability-change')).toBe(false);
  });

  it('skips command-hidden menu items during arrow navigation without moving focus on invalidation', async () => {
    fixture = await createFixture(html`
      <nve-menu>
        <nve-menu-item id="before-hidden">Before</nve-menu-item>
        <nve-menu-item command="--close" commandfor="navigation-panel" command-unavailable="hidden">Close</nve-menu-item>
        <nve-menu-item id="after-hidden">After</nve-menu-item>
      </nve-menu>
      <nve-workspace style="width:600px;height:300px">
        <nve-workspace-panel id="navigation-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const menu = fixture.querySelector('nve-menu')!;
    const before = fixture.querySelector<HTMLElement>('#before-hidden')!;
    const after = fixture.querySelector<HTMLElement>('#after-hidden')!;
    await elementIsStable(workspace);
    await elementIsStable(menu);
    before.focus();
    before.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    expect(after.matches(':focus')).toBe(true);

    workspace.closable = true;
    await elementIsStable(workspace);
    expect(after.matches(':focus')).toBe(true);
    expect(Array.from(menu.querySelectorAll('nve-menu-item')).filter(item => item.tabIndex === 0)).toHaveLength(1);
    after.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp', bubbles: true, composed: true }));
    expect(menu.querySelector('[command]')!.matches(':focus')).toBe(true);

    workspace.closable = false;
    await elementIsStable(workspace);
    before.focus();
    before.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    expect(after.matches(':focus')).toBe(true);
    workspace.closable = true;
    await elementIsStable(workspace);
    expect(after.matches(':focus')).toBe(true);
    expect(Array.from(menu.querySelectorAll('nve-menu-item')).filter(item => item.tabIndex === 0)).toHaveLength(1);
  });

  it('preserves authored disablement while availability changes', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="authored-panel" command-unavailable="disabled" disabled>Close</nve-button>
      <nve-workspace closable style="width:600px;height:300px">
        <nve-workspace-panel id="authored-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    expect(invoker.hasAttribute('disabled')).toBe(true);

    workspace.closable = false;
    await elementIsStable(workspace);
    invoker.disabled = false;
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    expect(invoker.hasAttribute('disabled')).toBe(false);

    invoker.disabled = true;
    workspace.closable = true;
    await elementIsStable(workspace);
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    expect(invoker.hasAttribute('disabled')).toBe(true);
    invoker.disabled = false;
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
  });

  it('refreshes container-targeted availability when the invoker value changes', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="availability-workspace" value="first-panel" command-unavailable="disabled">Close</nve-button>
      <nve-workspace id="availability-workspace" closable style="width:600px;height:300px">
        <nve-workspace-panel id="first-panel">First</nve-workspace-panel>
        <nve-workspace-panel id="second-panel">Second</nve-workspace-panel>
      </nve-workspace>
    `);
    const workspace = fixture.querySelector('nve-workspace')!;
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(workspace);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));
    invoker.value = 'missing-panel';
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    invoker.value = 'second-panel';
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
  });

  it('tracks a referenced panel through detachment and a new owner', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" command-unavailable="disabled">Close</nve-button>
      <nve-workspace id="first-owner" closable style="width:600px;height:300px">
        <nve-workspace-panel id="moving-panel">Activity</nve-workspace-panel>
      </nve-workspace>
      <nve-workspace id="second-owner" style="width:600px;height:300px"></nve-workspace>
    `);
    const invoker = fixture.querySelector('nve-button')!;
    const firstOwner = fixture.querySelector('nve-workspace')!;
    const secondOwner = fixture.querySelectorAll('nve-workspace')[1]!;
    const panel = fixture.querySelector('nve-workspace-panel')!;
    invoker.commandForElement = panel;
    await elementIsStable(firstOwner);
    await elementIsStable(invoker);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));

    panel.remove();
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    secondOwner.append(panel);
    await elementIsStable(secondOwner);
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    secondOwner.closable = true;
    await elementIsStable(secondOwner);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));

    firstOwner.closable = false;
    await elementIsStable(firstOwner);
    expect(invoker.disabled).toBe(false);
  });

  it('clears derived disablement without subscribing when the new target has no availability method', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="unavailable-panel" command-unavailable="disabled">Close</nve-button>
      <div id="ordinary-command-target"></div>
      <nve-workspace style="width:600px;height:300px">
        <nve-workspace-panel id="unavailable-panel">Activity</nve-workspace-panel>
      </nve-workspace>
    `);
    const invoker = fixture.querySelector('nve-button')!;
    const workspace = fixture.querySelector('nve-workspace')!;
    const target = fixture.querySelector<HTMLElement>('#ordinary-command-target')!;
    await elementIsStable(workspace);
    await vi.waitFor(() => expect(invoker.disabled).toBe(true));
    const subscribe = vi.spyOn(target, 'addEventListener');
    invoker.commandForElement = target;
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);
    expect(subscribe.mock.calls.some(([type]) => type === 'command-availability-change')).toBe(false);
    const command = vi.fn();
    target.addEventListener('command', command);
    await emulateClick(invoker);
    expect(command).toHaveBeenCalledOnce();
  });

  it('can explicitly discover an attribute target inserted after initial rendering', async () => {
    fixture = await createFixture(html`
      <nve-button command="--close" commandfor="late-panel" command-unavailable="disabled">Close</nve-button>
    `);
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(false);

    const workspace = document.createElement('nve-workspace');
    const panel = document.createElement('nve-workspace-panel');
    panel.id = 'late-panel';
    workspace.append(panel);
    fixture.append(workspace);
    await elementIsStable(workspace);
    invoker.refreshCommandAvailability();
    await elementIsStable(invoker);
    expect(invoker.disabled).toBe(true);
    workspace.closable = true;
    await elementIsStable(workspace);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));
  });

  it('updates dashboard panel movement availability after execution and permission changes', async () => {
    const layout = {
      version: 1,
      grid: { flow: 'vertical', tracks: 4 },
      items: [{ id: 'moving-dashboard-panel', column: 1, row: 0, columnSpan: 1, rowSpan: 1 }]
    } satisfies DashboardLayout;
    fixture = await createFixture(html`
      <nve-button command="--move-left" commandfor="moving-dashboard-panel" command-unavailable="disabled">Move left</nve-button>
      <nve-dashboard rearrangeable .value=${layout} style="width:600px;height:300px">
        <nve-dashboard-panel id="moving-dashboard-panel">Activity</nve-dashboard-panel>
      </nve-dashboard>
    `);
    const dashboard = fixture.querySelector('nve-dashboard')!;
    const panel = fixture.querySelector('nve-dashboard-panel')!;
    const invoker = fixture.querySelector('nve-button')!;
    await elementIsStable(dashboard);
    await vi.waitFor(() => expect(panel.isCommandAvailable('--move-left')).toBe(true));
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));

    panel.moveDisabled = true;
    await elementIsStable(panel);
    await vi.waitFor(() => expect(invoker.disabled).toBe(true));
    panel.moveDisabled = false;
    await elementIsStable(panel);
    await vi.waitFor(() => expect(invoker.disabled).toBe(false));
    await emulateClick(invoker);
    await elementIsStable(dashboard);
    await vi.waitFor(() => expect(invoker.disabled).toBe(true));
    expect(dashboard.value.items[0]!.column).toBe(0);
  });
});
