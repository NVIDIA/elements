// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

import { Workspace, WorkspacePanel, WorkspacePanelContent } from '@nvidia-elements/core/workspace';
import '@nvidia-elements/core/workspace/define.js';

describe(WorkspacePanelContent.metadata.tag, () => {
  let fixture: HTMLElement;
  let workspace: Workspace;
  let panel: WorkspacePanel;
  let element: WorkspacePanelContent;
  let applicationContent: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-workspace
        style="inline-size: 320px; block-size: 400px;"
        value='{"version":1,"closed":[],"root":{"type":"group","panels":["content"],"active":"content"}}'
      >
        <nve-workspace-panel id="content">
          <nve-workspace-panel-header>Header</nve-workspace-panel-header>
          <nve-workspace-panel-content style="--padding: 12px;">
            <div style="block-size: 100%;">Application content</div>
          </nve-workspace-panel-content>
          <nve-workspace-panel-footer>Footer</nve-workspace-panel-footer>
        </nve-workspace-panel>
      </nve-workspace>
    `);
    workspace = fixture.querySelector(Workspace.metadata.tag)!;
    panel = workspace.querySelector(WorkspacePanel.metadata.tag)!;
    element = panel.querySelector(WorkspacePanelContent.metadata.tag)!;
    applicationContent = element.querySelector('div')!;
    await elementIsStable(workspace);
    await elementIsStable(panel);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(WorkspacePanelContent.metadata.tag)).toBeDefined();
  });

  it('should project supplied content through its default slot', () => {
    const slot = element.shadowRoot!.querySelector('slot')!;
    expect(slot.assignedElements()).toEqual([applicationContent]);
  });

  it('should fill the panel body and resize slotted content with the workspace', async () => {
    const body = panel.shadowRoot!.querySelector<HTMLElement>('.body')!;
    const bodyHeight = body.getBoundingClientRect().height;

    expect(bodyHeight).toBeGreaterThan(0);
    expect(element.getBoundingClientRect().height).toBeCloseTo(bodyHeight);
    expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight - 24);
    expect(body.scrollHeight).toBe(body.clientHeight);

    workspace.style.blockSize = '520px';
    await vi.waitFor(() => {
      expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight + 120 - 24);
    });

    workspace.style.blockSize = '400px';
    await vi.waitFor(() => {
      expect(applicationContent.getBoundingClientRect().height).toBeCloseTo(bodyHeight - 24);
    });
  });

  it('should keep taller content scrollable inside the panel body', () => {
    const body = panel.shadowRoot!.querySelector<HTMLElement>('.body')!;
    const footer = panel.querySelector('nve-workspace-panel-footer')!;
    const footerTop = footer.getBoundingClientRect().top;
    applicationContent.style.minBlockSize = '480px';

    expect(element.getBoundingClientRect().height).toBeCloseTo(body.getBoundingClientRect().height);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(footer.getBoundingClientRect().top).toBeCloseTo(footerTop);
    body.scrollTop = body.scrollHeight;
    expect(body.scrollTop).toBeGreaterThan(0);
  });
});
