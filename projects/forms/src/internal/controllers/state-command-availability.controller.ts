// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from './types.js';

type CommandAvailabilityHost = ReactiveElement & {
  commandUnavailable: 'disabled' | 'hidden' | undefined;
  command?: string;
  commandForElement: HTMLElement | null;
};

type CommandReceiver = HTMLElement & {
  isCommandAvailable(command: string, context: HTMLElement): boolean;
};

function supportsCommandAvailability(target: HTMLElement | null): target is CommandReceiver {
  return !!target && 'isCommandAvailable' in target && typeof target.isCommandAvailable === 'function';
}

/** Observes an optional receiver capability independently of command activation. */
export class StateCommandAvailabilityController<T extends CommandAvailabilityHost> implements ReactiveController {
  #target: HTMLElement | null = null;
  #receiver: CommandReceiver | null = null;
  #generation = 0;
  #connection?: AbortController;
  #awaitingUpgrade = false;
  #enabled = false;

  constructor(
    private readonly host: T,
    private readonly setUnavailable: (unavailable: boolean) => void
  ) {
    host.addController(this);
  }

  hostUpdated() {
    this.refresh();
  }

  hostDisconnected() {
    this.#connection?.abort();
    this.#connection = undefined;
    this.#enabled = false;
    this.#unbind();
    this.setUnavailable(false);
  }

  refresh() {
    const target = this.#updateConnection() && this.host.command ? this.host.commandForElement : null;

    if (target !== this.#target) {
      this.#unbind();
      this.#target = target;
    }

    if (supportsCommandAvailability(target)) {
      if (this.#receiver !== target) {
        this.#receiver = target;
        target.addEventListener('command-availability-change', this.#onAvailabilityChange);
      }
      this.setUnavailable(!target.isCommandAvailable(this.host.command!, this.host));
    } else {
      this.#receiver?.removeEventListener('command-availability-change', this.#onAvailabilityChange);
      this.#receiver = null;
      this.setUnavailable(false);
      this.#waitForUpgrade(target);
    }
  }

  #updateConnection() {
    const enabled = this.host.isConnected && this.host.commandUnavailable !== undefined;
    if (enabled && !this.#enabled) {
      this.#enabled = true;
      this.#retryAfterConnection();
    } else if (!enabled && this.#enabled) {
      this.#enabled = false;
      this.#connection?.abort();
      this.#connection = undefined;
    }
    return enabled;
  }

  #onAvailabilityChange = (event: Event) => {
    if (event.target === this.#receiver) this.refresh();
  };

  #unbind() {
    this.#receiver?.removeEventListener('command-availability-change', this.#onAvailabilityChange);
    this.#receiver = null;
    this.#target = null;
    this.#awaitingUpgrade = false;
    this.#generation++;
  }

  #retryAfterConnection() {
    const connection = (this.#connection = new AbortController());
    queueMicrotask(() => {
      if (!connection.signal.aborted) this.refresh();
    });
    if (this.host.ownerDocument.readyState === 'loading') {
      this.host.ownerDocument.addEventListener('DOMContentLoaded', () => this.refresh(), {
        once: true,
        signal: connection.signal
      });
    }
  }

  #waitForUpgrade(target: HTMLElement | null) {
    if (!target || this.#awaitingUpgrade || !target.localName.includes('-')) return;
    const root = target.getRootNode() as Node & { customElementRegistry?: CustomElementRegistry | null };
    const registry =
      'customElementRegistry' in root ? root.customElementRegistry : target.ownerDocument.defaultView?.customElements;
    if (!registry || registry.get(target.localName)) return;
    this.#awaitingUpgrade = true;
    const reference = new WeakRef(this);
    const generation = this.#generation;
    void registry.whenDefined(target.localName).then(
      () => {
        const controller = reference.deref();
        if (controller && controller.#generation === generation) controller.refresh();
      },
      () => undefined
    );
  }
}
