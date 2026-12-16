// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { createFixture, elementIsStable, emulateClick, removeFixture } from '@internals/testing';
import type { Workspace, WorkspaceCloseDetail, WorkspaceLayout, WorkspacePanel } from './index.js';
import './define.js';

const arrangement = {
  version: 1,
  closed: [],
  root: {
    type: 'split',
    axis: 'horizontal',
    weights: [1, 1],
    children: [
      { type: 'group', panels: ['a', 'b'], active: 'a' },
      { type: 'group', panels: ['c'], active: 'c' }
    ]
  }
} satisfies WorkspaceLayout;

function command(target: HTMLElement, name = '--request-close') {
  target.dispatchEvent(new CommandEvent('command', { command: name }));
}

describe('workspace close behavior', () => {
  let fixture: HTMLElement;
  let workspace: Workspace;
  let panel: WorkspacePanel;
  let change: ReturnType<typeof vi.fn>;

  function control(id: string) {
    return workspace.shadowRoot!.querySelector<HTMLElement>(`[data-close="${id}"]`)!;
  }

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-workspace closable .value=${arrangement} style="width:800px;height:320px">
        <nve-workspace-panel id="a"
          ><nve-workspace-panel-header>Alpha</nve-workspace-panel-header><input aria-label="Notes" value="retained"
        /></nve-workspace-panel>
        <nve-workspace-panel id="b"><nve-workspace-panel-header>Beta</nve-workspace-panel-header></nve-workspace-panel>
        <nve-workspace-panel id="c"><nve-workspace-panel-header>Gamma</nve-workspace-panel-header></nve-workspace-panel>
      </nve-workspace>
    `);
    workspace = fixture.querySelector('nve-workspace')!;
    panel = workspace.querySelector<WorkspacePanel>('#a')!;
    await elementIsStable(workspace);
    change = vi.fn();
    workspace.addEventListener('change', change);
  });

  afterEach(() => removeFixture(fixture));

  async function expectCanceledClose(target: WorkspacePanel, invoke: () => unknown) {
    const before = workspace.value;
    const request = vi.fn((event: Event) => {
      expect(event).toBeInstanceOf(CustomEvent);
      expect((event as CustomEvent<WorkspaceCloseDetail>).detail.panel).toBe(target);
      expect(event.target).toBe(workspace);
      expect(event.bubbles).toBe(true);
      expect(event.composed).toBe(true);
      expect(event.cancelable).toBe(true);
      expect(workspace.value).toBe(before);
      expect(change).not.toHaveBeenCalled();
      event.preventDefault();
    });
    fixture.addEventListener('close-request', request);
    const close = vi.fn();
    workspace.addEventListener('close', close);

    await invoke();
    await elementIsStable(workspace);
    expect(request).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
    expect(workspace.value).toBe(before);
    expect(change).not.toHaveBeenCalled();
  }

  it('lets listeners cancel a close request from a tab close button', async () => {
    await expectCanceledClose(panel, () => emulateClick(control('a')));
  });

  it('lets listeners cancel a close request from a single-panel close button', async () => {
    const singleton = workspace.querySelector<WorkspacePanel>('#c')!;
    await expectCanceledClose(singleton, () => emulateClick(control('c')));
  });

  it('keeps focus on a canceled tab close and focuses the companion panel after closing', async () => {
    const button = control('a');
    await elementIsStable(button);
    button.focus();
    expect(workspace.shadowRoot!.activeElement).toBe(button);
    workspace.addEventListener('close-request', event => event.preventDefault(), { once: true });
    await userEvent.keyboard('{Enter}');
    await elementIsStable(workspace);
    expect(workspace.shadowRoot!.activeElement).toBe(button);
    expect(workspace.value?.closed).toEqual([]);
    expect(change).not.toHaveBeenCalled();

    await userEvent.keyboard('{Enter}');
    await elementIsStable(workspace);
    expect(workspace.value?.closed).toEqual(['a']);
    const companion = workspace.querySelector('#b')!;
    await vi.waitFor(() =>
      expect(companion.shadowRoot!.activeElement).toBe(companion.shadowRoot!.querySelector('.body'))
    );
    expect(change).toHaveBeenCalledOnce();
  });

  it('preserves focused application content when a close request is canceled', async () => {
    const input = panel.querySelector('input')!;
    input.focus();
    expect(document.activeElement).toBe(input);
    workspace.addEventListener('close-request', event => event.preventDefault());
    command(panel);
    await elementIsStable(workspace);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('retained');
    expect(change).not.toHaveBeenCalled();
  });

  it('keeps focus where the application moves it when a panel closes', async () => {
    const outside = document.createElement('button');
    outside.textContent = 'Document list';
    fixture.append(outside);
    workspace.addEventListener('close', () => outside.focus());

    const button = control('a');
    await elementIsStable(button);
    button.focus();
    await userEvent.keyboard('{Enter}');
    await elementIsStable(workspace);

    expect(workspace.value?.closed).toEqual(['a']);
    expect(document.activeElement).toBe(outside);
  });

  it('focuses the remaining group when a close listener closes the companion panel', async () => {
    const companion = workspace.querySelector<WorkspacePanel>('#b')!;
    const remaining = workspace.querySelector<WorkspacePanel>('#c')!;
    workspace.addEventListener('close', () => command(companion, '--close'), { once: true });

    const button = control('a');
    await elementIsStable(button);
    button.focus();
    await userEvent.keyboard('{Enter}');
    await elementIsStable(workspace);

    expect(workspace.value?.closed).toEqual(['a', 'b']);
    expect(remaining.shadowRoot!.activeElement).toBe(remaining.shadowRoot!.querySelector('.body'));
  });

  it('leaves focus on the document when a close listener closes every remaining panel', async () => {
    const companion = workspace.querySelector<WorkspacePanel>('#b')!;
    const remaining = workspace.querySelector<WorkspacePanel>('#c')!;
    workspace.addEventListener(
      'close',
      () => {
        command(companion, '--close');
        command(remaining, '--close');
      },
      { once: true }
    );

    const button = control('a');
    await elementIsStable(button);
    button.focus();
    await userEvent.keyboard('{Enter}');
    await elementIsStable(workspace);

    expect(workspace.value?.closed).toEqual(['a', 'b', 'c']);
    expect(document.activeElement).toBe(document.body);
  });

  it('emits a non-cancelable close after updating the layout and before change', async () => {
    const input = panel.querySelector('input')!;
    const request = vi.fn(() => expect(workspace.value?.closed).toEqual([]));
    const close = vi.fn((event: Event) => {
      expect(event.target).toBe(workspace);
      expect(event.bubbles).toBe(true);
      expect(event.composed).toBe(true);
      expect(event.cancelable).toBe(false);
      expect((event as CustomEvent<WorkspaceCloseDetail>).detail.panel).toBe(panel);
      expect(workspace.value?.closed).toEqual(['a']);
      expect(panel.parentElement).toBe(workspace);
      expect(panel.querySelector('input')).toBe(input);
      event.preventDefault();
      expect(event.defaultPrevented).toBe(false);
    });
    workspace.addEventListener('close-request', request);
    fixture.addEventListener('close', close);

    command(panel);
    await elementIsStable(workspace);
    expect(request).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledBefore(close);
    expect(close).toHaveBeenCalledBefore(change);
  });

  it('commits only once if a request listener closes the panel directly', async () => {
    const close = vi.fn();
    workspace.addEventListener('close', close);
    workspace.addEventListener('close-request', () => command(panel, '--close'));
    command(panel);
    await elementIsStable(workspace);
    expect(workspace.value?.closed).toEqual(['a']);
    expect(close).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledOnce();
  });

  it('commits the close if a listener waits before canceling', async () => {
    const request = vi.fn(async (event: Event) => {
      await Promise.resolve();
      event.preventDefault();
    });
    const close = vi.fn();
    workspace.addEventListener('close-request', request);
    workspace.addEventListener('close', close);

    command(panel);
    expect(close).toHaveBeenCalledOnce();
    expect(workspace.value?.closed).toEqual(['a']);

    await elementIsStable(workspace);
    expect(request).toHaveBeenCalledOnce();
    expect(workspace.value?.closed).toEqual(['a']);
    expect(change).toHaveBeenCalledOnce();
  });

  it('ignores a nested close request for the same panel', async () => {
    const request = vi.fn((event: Event) => {
      command(panel);
      event.preventDefault();
    });
    workspace.addEventListener('close-request', request);
    command(panel);
    await elementIsStable(workspace);
    expect(request).toHaveBeenCalledOnce();
    expect(workspace.value?.closed).toEqual([]);
    expect(change).not.toHaveBeenCalled();
  });

  it('applies a value that closes a panel without emitting close events', async () => {
    const closeRequest = vi.fn();
    const close = vi.fn();
    workspace.addEventListener('close-request', closeRequest);
    workspace.addEventListener('close', close);

    workspace.value = { ...arrangement, closed: ['a'] };
    await elementIsStable(workspace);

    expect(workspace.value?.closed).toEqual(['a']);
    expect(closeRequest).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it('does not emit close events when the application removes a supplied panel', async () => {
    const closeRequest = vi.fn();
    const close = vi.fn();
    workspace.addEventListener('close-request', closeRequest);
    workspace.addEventListener('close', close);

    panel.remove();
    await elementIsStable(workspace);

    expect(workspace.shadowRoot!.querySelector('[data-panel="a"]')).toBeNull();
    expect(closeRequest).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it('closes against the current layout after a listener changes the arrangement', async () => {
    const replacement = {
      version: 1,
      closed: [],
      root: { type: 'group', panels: ['c', 'a', 'b'], active: 'b' }
    } satisfies WorkspaceLayout;
    panel.querySelector('input')!.focus();
    workspace.addEventListener('close-request', () => {
      workspace.value = replacement;
    });
    command(panel);
    await elementIsStable(workspace);
    expect(workspace.value).toEqual({ ...replacement, closed: ['a'] });
    expect(workspace.shadowRoot!.activeElement?.getAttribute('data-panel')).toBe('c');
    expect(change).toHaveBeenCalledOnce();
  });

  function expectAbandonedClose(update: () => void, closed: string[] = []) {
    const closeRequest = vi.fn(update);
    workspace.addEventListener('close-request', closeRequest, { once: true });
    const close = vi.fn();
    workspace.addEventListener('close', close);
    command(panel);
    expect(closeRequest).toHaveBeenCalledOnce();
    expect(workspace.value?.closed).toEqual(closed);
    expect(close).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  }

  it('abandons the close when a listener disables closing', () => {
    expectAbandonedClose(() => {
      workspace.closable = false;
    });
  });

  it('abandons the close when a listener assigns a layout with the panel closed', () => {
    expectAbandonedClose(() => {
      workspace.value = { ...arrangement, closed: ['a'] };
    }, ['a']);
  });

  it('abandons the close when the target is absent from the updated layout', () => {
    expectAbandonedClose(() => {
      workspace.value = { version: 1, root: { type: 'group', panels: ['b', 'c'], active: 'b' }, closed: [] };
    });
  });

  it('abandons the close when a listener removes the panel', () => {
    expectAbandonedClose(() => panel.remove());
  });

  it('abandons the close when a listener renames the panel', () => {
    expectAbandonedClose(() => {
      panel.id = 'renamed';
    });
  });

  it('abandons the close when a listener replaces the panel with the same ID', () => {
    expectAbandonedClose(() => panel.replaceWith(panel.cloneNode(true)));
  });

  it('abandons the close when a listener disconnects the workspace', () => {
    expectAbandonedClose(() => workspace.remove());
  });

  it('ignores a stale control whose panel was replaced with the same ID', async () => {
    const request = vi.fn();
    workspace.addEventListener('close-request', request);
    const button = control('a');
    panel.replaceWith(panel.cloneNode(true));
    button.click();
    expect(request).not.toHaveBeenCalled();
    expect(workspace.value?.closed).toEqual([]);
    await elementIsStable(workspace);
    await emulateClick(control('a'));
    await elementIsStable(workspace);
    expect(request).toHaveBeenCalledOnce();
    expect(workspace.value?.closed).toEqual(['a']);
  });
});
