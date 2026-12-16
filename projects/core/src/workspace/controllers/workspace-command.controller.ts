// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveControllerHost } from 'lit';

import type { WorkspacePanel } from '../panel/panel.js';

import type { WorkspaceCommandContext, WorkspaceCommandEvent } from '../workspace.types.js';

interface WorkspaceCommandDelegate {
  readonly getPanels: () => readonly WorkspacePanel[];
  readonly canOpenPanel: (anchor: string) => boolean;
  readonly canSelectPanel: (anchor: string) => boolean;
  readonly canClosePanel: (anchor: string) => boolean;
  readonly canPlacePanel: (anchor: string, placement: unknown) => boolean;
  readonly canEnterFullscreen: (anchor: string) => boolean;
  readonly canExitFullscreen: (anchor: string) => boolean;
  readonly canToggleFullscreen: (anchor: string) => boolean;

  readonly activatePanel: (anchor: string, operation: 'open' | 'select') => void;
  readonly closePanel: (anchor: string) => void;
  readonly requestClosePanel: (anchor: string) => void;
  readonly placePanel: (anchor: string, placement: unknown) => void;
  readonly enterFullscreen: (anchor: string) => void;
  readonly exitFullscreen: () => void;
  readonly toggleFullscreen: (anchor: string) => void;
}

export class WorkspaceCommandController {
  readonly #host: HTMLElement & ReactiveControllerHost;
  readonly #delegate: WorkspaceCommandDelegate;
  #availabilityInvalid = false;

  constructor(host: HTMLElement & ReactiveControllerHost, delegate: WorkspaceCommandDelegate) {
    this.#host = host;
    this.#delegate = delegate;
    host.addController(this);
  }

  hostConnected() {
    this.#host.addEventListener('command', this.#command, true);
    this.invalidateAvailability();
  }

  hostDisconnected() {
    this.#host.removeEventListener('command', this.#command, true);
    this.#availabilityInvalid = false;
  }

  // eslint-disable-next-line complexity -- Keep availability routing in one command switch.
  isCommandAvailable(command: string, context: WorkspaceCommandContext = {}): boolean {
    const anchor = context.value;
    if (!anchor) return false;

    switch (command) {
      case '--open':
        return this.#delegate.canOpenPanel(anchor);
      case '--select':
        return this.#delegate.canSelectPanel(anchor);
      case '--close':
      case '--request-close':
        return this.#delegate.canClosePanel(anchor);
      case '--place':
        return this.#delegate.canPlacePanel(anchor, context.placement);
      case '--enter-fullscreen':
        return this.#delegate.canEnterFullscreen(anchor);
      case '--exit-fullscreen':
        return this.#delegate.canExitFullscreen(anchor);
      case '--toggle-fullscreen':
        return this.#delegate.canToggleFullscreen(anchor);
      default:
        return false;
    }
  }

  invalidateAvailability() {
    this.#availabilityInvalid = true;
    this.#host.requestUpdate();
  }

  flushAvailability() {
    if (!this.#availabilityInvalid || !this.#host.isConnected) return;
    this.#availabilityInvalid = false;
    for (const panel of this.#delegate.getPanels()) {
      panel._notifyCommandAvailability();
    }
    this.#host.dispatchEvent(new Event('command-availability-change', { bubbles: true, composed: true }));
  }

  // eslint-disable-next-line complexity -- Keep invoker checks and command routing together.
  #command = (event: WorkspaceCommandEvent) => {
    const { command, source } = event;
    if (!command || event.defaultPrevented) return;
    if (source?.disabled || source?.readOnly) return;

    const context = this.#resolveCommandContext(event);
    if (!context || !this.isCommandAvailable(command, context)) return;
    const { value: anchor } = context;

    switch (command) {
      case '--open':
        this.#delegate.activatePanel(anchor, 'open');
        break;
      case '--select':
        this.#delegate.activatePanel(anchor, 'select');
        break;
      case '--close':
        this.#delegate.closePanel(anchor);
        break;
      case '--request-close':
        this.#delegate.requestClosePanel(anchor);
        break;
      case '--place':
        this.#delegate.placePanel(anchor, context.placement);
        break;
      case '--enter-fullscreen':
        this.#delegate.enterFullscreen(anchor);
        break;
      case '--exit-fullscreen':
        this.#delegate.exitFullscreen();
        break;
      case '--toggle-fullscreen':
        this.#delegate.toggleFullscreen(anchor);
        break;
    }
  };

  #resolveCommandContext(event: WorkspaceCommandEvent) {
    const panel = this.#findCommandPanel(event);
    if (!panel) return undefined;

    return { value: panel.id, placement: event.source?.placement };
  }

  #findCommandPanel(event: WorkspaceCommandEvent) {
    const panels = this.#delegate.getPanels();
    if (event.target === this.#host) {
      const anchor = event.source?.value;
      return panels.find(panel => panel.id === anchor);
    }
    return panels.find(panel => panel === event.target);
  }
}
