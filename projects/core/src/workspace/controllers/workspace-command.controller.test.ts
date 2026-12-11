// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, removeFixture } from '@internals/testing';
import { WorkspaceCommandController } from './workspace-command.controller.js';

import '../define.js';

function createHost() {
  return Object.assign(document.createElement('div'), {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
    fullscreenable: true
  });
}

describe('WorkspaceCommandController', () => {
  let fixture: HTMLElement;
  let host: ReturnType<typeof createHost>;
  let controller: WorkspaceCommandController;
  let delegate: ConstructorParameters<typeof WorkspaceCommandController>[1];
  beforeEach(async () => {
    fixture = await createFixture(html`<div></div>`);
    host = createHost();
    const panels = ['a', 'b'].map(id => Object.assign(document.createElement('nve-workspace-panel'), { id }));
    host.append(...panels);
    fixture.append(host);
    delegate = {
      getPanels: () => panels,
      canOpenPanel: vi.fn(() => true),
      canSelectPanel: vi.fn(() => true),
      canClosePanel: vi.fn(() => true),
      canPlacePanel: vi.fn(() => true),
      canEnterFullscreen: vi.fn(() => true),
      canExitFullscreen: vi.fn(() => true),
      canToggleFullscreen: vi.fn(() => true),

      activatePanel: vi.fn(),
      closePanel: vi.fn(),
      requestClosePanel: vi.fn(),
      placePanel: vi.fn(),
      enterFullscreen: vi.fn(),
      exitFullscreen: vi.fn(),
      toggleFullscreen: vi.fn()
    };
    controller = new WorkspaceCommandController(host, delegate);
    controller.hostConnected();
  });

  afterEach(() => {
    controller.hostDisconnected();
    removeFixture(fixture);
  });

  function command(name: string, value: string, disabled = false) {
    const source = Object.assign(document.createElement('button'), { value, disabled });
    host.dispatchEvent(
      Object.assign(new Event('command', { bubbles: true, cancelable: true }), { command: name, source })
    );
  }

  it('uses the addressed panel for a panel-targeted command', () => {
    const source = Object.assign(document.createElement('button'), { value: 'a' });
    const panel = host.querySelector('#b')!;
    panel.dispatchEvent(Object.assign(new Event('command'), { command: '--close', source }));

    expect(delegate.closePanel).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('ignores commands addressed to application content inside a panel', () => {
    const source = Object.assign(document.createElement('button'), { value: 'a' });
    const target = document.createElement('div');
    host.querySelector('#b')!.append(target);
    target.dispatchEvent(Object.assign(new Event('command'), { command: '--close', source }));

    expect(delegate.closePanel).not.toHaveBeenCalled();
  });

  it('rejects commands from disabled sources', () => {
    command('--close', 'a', true);
    expect(delegate.closePanel).not.toHaveBeenCalled();
  });

  it('rejects commands targeting missing panels', () => {
    command('--close', 'missing');
    expect(delegate.closePanel).not.toHaveBeenCalled();
  });

  it('rejects an unknown command and a close command without an anchor', () => {
    expect(controller.isCommandAvailable('--unknown', { value: 'a' })).toBe(false);
    expect(controller.isCommandAvailable('--close')).toBe(false);
    expect(delegate.canClosePanel).not.toHaveBeenCalled();
  });

  it('checks open eligibility before dispatching activation', () => {
    vi.mocked(delegate.canOpenPanel).mockReturnValueOnce(false);

    command('--open', 'b');
    expect(delegate.canOpenPanel).toHaveBeenCalledExactlyOnceWith('b');
    expect(delegate.activatePanel).not.toHaveBeenCalled();

    command('--open', 'b');
    expect(delegate.activatePanel).toHaveBeenCalledExactlyOnceWith('b', 'open');
  });

  it('dispatches an available selection to the activation delegate', () => {
    command('--select', 'b');
    expect(delegate.canSelectPanel).toHaveBeenCalledExactlyOnceWith('b');
    expect(delegate.activatePanel).toHaveBeenCalledExactlyOnceWith('b', 'select');
  });

  it('dispatches a direct close to the close delegate', () => {
    command('--close', 'a');
    expect(delegate.closePanel).toHaveBeenCalledExactlyOnceWith('a');
    expect(delegate.requestClosePanel).not.toHaveBeenCalled();
  });

  it('dispatches close requests to the request delegate with the panel ID', () => {
    command('--request-close', 'a');
    expect(delegate.requestClosePanel).toHaveBeenCalledExactlyOnceWith('a');
    expect(delegate.closePanel).not.toHaveBeenCalled();
  });

  it('skips both close actions when closing is unavailable', () => {
    vi.mocked(delegate.canClosePanel).mockReturnValue(false);

    command('--close', 'a');
    command('--request-close', 'b');
    expect(delegate.canClosePanel).toHaveBeenNthCalledWith(1, 'a');
    expect(delegate.canClosePanel).toHaveBeenNthCalledWith(2, 'b');
    expect(delegate.closePanel).not.toHaveBeenCalled();
    expect(delegate.requestClosePanel).not.toHaveBeenCalled();
  });

  it('checks availability and executes placement with the same anchor and placement', () => {
    const placement = { operation: 'join', target: 'b' };
    const source = Object.assign(document.createElement('button'), { value: 'a', placement });
    host.dispatchEvent(Object.assign(new Event('command'), { command: '--place', source }));

    expect(delegate.canPlacePanel).toHaveBeenCalledExactlyOnceWith('a', placement);
    expect(delegate.placePanel).toHaveBeenCalledExactlyOnceWith('a', placement);
    expect(delegate.canPlacePanel).toHaveBeenCalledBefore(delegate.placePanel);
  });

  it('passes the invoker anchor when checking eligibility for fullscreen exit', () => {
    command('--exit-fullscreen', 'b');

    expect(delegate.canExitFullscreen).toHaveBeenCalledExactlyOnceWith('b');
    expect(delegate.exitFullscreen).toHaveBeenCalledOnce();
  });

  it('routes fullscreen toggle to its delegate with the invoker anchor', () => {
    command('--toggle-fullscreen', 'b');

    expect(delegate.canToggleFullscreen).toHaveBeenCalledExactlyOnceWith('b');
    expect(delegate.toggleFullscreen).toHaveBeenCalledExactlyOnceWith('b');
    expect(delegate.enterFullscreen).not.toHaveBeenCalled();
    expect(delegate.exitFullscreen).not.toHaveBeenCalled();
  });

  it('coalesces availability invalidation and removes command listeners on disconnect', () => {
    const availability = vi.fn();
    host.addEventListener('command-availability-change', availability);
    controller.invalidateAvailability();
    controller.invalidateAvailability();
    controller.flushAvailability();
    controller.flushAvailability();
    expect(availability).toHaveBeenCalledOnce();
    controller.hostDisconnected();
    command('--close', 'a');
    expect(delegate.closePanel).not.toHaveBeenCalled();
  });
});
