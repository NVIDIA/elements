// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

import { WorkspaceCloseController } from './workspace-close.controller.js';

import type { Workspace } from '../workspace.js';
import type { WorkspaceCloseDetail } from '../workspace.types.js';
import type { WorkspacePanel } from '../panel/panel.js';

import '../define.js';

describe('WorkspaceCloseController', () => {
  let fixture: HTMLElement;
  let workspace: Workspace;
  let panel: WorkspacePanel;
  let companion: WorkspacePanel;
  let controller: WorkspaceCloseController;
  let commit: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-workspace closable>
        <nve-workspace-panel id="a">Alpha</nve-workspace-panel>
        <nve-workspace-panel id="b">Beta</nve-workspace-panel>
      </nve-workspace>
    `);
    workspace = fixture.querySelector('nve-workspace')!;
    panel = workspace.querySelector<WorkspacePanel>('#a')!;
    companion = workspace.querySelector<WorkspacePanel>('#b')!;
    commit = vi.fn();
    controller = new WorkspaceCloseController(workspace, {
      getPanel: id => workspace.querySelector<WorkspacePanel>(`#${id}`) ?? undefined,
      getLayout: () => workspace.value,
      commit
    });
    await elementIsStable(workspace);
  });

  afterEach(() => removeFixture(fixture));

  it('ignores a close request for a panel that is no longer supplied', () => {
    const request = vi.fn();
    workspace.addEventListener('close-request', request);
    panel.remove();

    expect(controller.canClose('a')).toBe(false);
    controller.requestClosePanel('a', panel);
    expect(request).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('leaves a panel open when a close request is canceled and accepts a later request', () => {
    workspace.addEventListener('close-request', event => event.preventDefault(), { once: true });

    controller.requestClosePanel('a', panel);
    expect(commit).not.toHaveBeenCalled();
    controller.requestClosePanel('a', panel);
    expect(commit).toHaveBeenCalledExactlyOnceWith({ ...workspace.value, closed: ['a'] }, panel);
  });

  it('only closes directly when eligible and never emits a close request', () => {
    workspace.closable = false;
    const request = vi.fn();
    workspace.addEventListener('close-request', request);

    expect(controller.canClose('a')).toBe(false);
    controller.closePanel('a');
    expect(commit).not.toHaveBeenCalled();
    workspace.closable = true;
    expect(controller.canClose('a')).toBe(true);
    controller.closePanel('a');
    expect(commit).toHaveBeenCalledExactlyOnceWith({ ...workspace.value, closed: ['a'] }, panel);
    expect(request).not.toHaveBeenCalled();
  });

  it('allows a listener to request closing a different panel during dispatch', () => {
    const requests: WorkspacePanel[] = [];
    commit.mockImplementation(next => {
      workspace.value = next;
    });
    workspace.addEventListener('close-request', event => {
      const { panel: target } = (event as CustomEvent<WorkspaceCloseDetail>).detail;
      requests.push(target);
      if (target === panel) controller.requestClosePanel('b', companion);
    });

    const layout = workspace.value;
    controller.requestClosePanel('a');
    expect(requests).toEqual([panel, companion]);
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenNthCalledWith(1, { ...layout, closed: ['b'] }, companion);
    expect(commit).toHaveBeenNthCalledWith(2, { ...layout, closed: ['b', 'a'] }, panel);
  });
});
