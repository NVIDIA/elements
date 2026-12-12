// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { canClosePanel, closePanel } from '../utils/model/operations.utils.js';

import type { WorkspacePanel } from '../panel/panel.js';

import type { WorkspaceCloseDetail, WorkspaceLayout } from '../workspace.types.js';

interface WorkspaceCloseHost extends HTMLElement {
  readonly closable: boolean;
}

interface WorkspaceCloseDelegate {
  readonly getPanel: (id: string) => WorkspacePanel | undefined;
  readonly getLayout: () => WorkspaceLayout | undefined;
  readonly commit: (layout: WorkspaceLayout, panel: WorkspacePanel) => void;
}

/** Resolves and revalidates close targets for commands and built-in controls. */
export class WorkspaceCloseController {
  readonly #host: WorkspaceCloseHost;
  readonly #delegate: WorkspaceCloseDelegate;
  readonly #pending = new Set<WorkspacePanel>();

  constructor(host: WorkspaceCloseHost, delegate: WorkspaceCloseDelegate) {
    this.#host = host;
    this.#delegate = delegate;
  }

  canClose(id: string) {
    return canClosePanel(this.#getTargetLayout(this.#delegate.getPanel(id), id), id);
  }

  closePanel(id: string) {
    const panel = this.#delegate.getPanel(id);
    if (panel) this.#close(panel, id);
  }

  requestClosePanel(id: string, panel = this.#delegate.getPanel(id)) {
    if (!this.#host.isConnected || !panel || this.#pending.has(panel)) return;
    if (!canClosePanel(this.#getTargetLayout(panel, id), id)) return;

    this.#pending.add(panel);
    try {
      const event = new CustomEvent<WorkspaceCloseDetail>('close-request', {
        detail: { panel },
        bubbles: true,
        composed: true,
        cancelable: true
      });
      if (!this.#host.dispatchEvent(event)) return;
    } finally {
      this.#pending.delete(panel);
    }
    this.#close(panel, id);
  }

  #close(panel: WorkspacePanel, id: string) {
    if (!this.#host.isConnected) return;
    const layout = this.#getTargetLayout(panel, id);
    const next = layout && closePanel(layout, id);
    if (next) this.#delegate.commit(next, panel);
  }

  #getTargetLayout(panel: WorkspacePanel | undefined, id: string): WorkspaceLayout | undefined {
    if (!id || !this.#host.closable || panel?.parentElement !== this.#host || panel.id !== id) return undefined;
    return this.#delegate.getLayout();
  }
}
