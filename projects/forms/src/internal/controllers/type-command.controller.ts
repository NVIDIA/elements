// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getFlattenedDOMTree } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type CommandBehaviorHost = ReactiveElement & {
  command?: string;
  commandForElement: HTMLElement | null;
  disabled?: boolean;
  readOnly?: boolean;
};

type TypeCommandControllerOptions = {
  events?: readonly string[];
};

export class TypeCommandController<T extends CommandBehaviorHost> implements ReactiveController {
  readonly #events: readonly string[];
  #listeners?: AbortController;

  constructor(
    private host: T,
    { events = ['click'] }: TypeCommandControllerOptions = {}
  ) {
    this.#events = [...new Set(events)];
    this.host.addController(this);
  }

  hostUpdated() {
    this.#removeCommandBehavior();
    if (!this.host.readOnly && !this.host.disabled && this.#events.length) {
      const { signal } = (this.#listeners = new AbortController());
      this.#events.forEach(eventType => this.host.addEventListener(eventType, this.#onCommand, { signal }));
    }
  }

  hostDisconnected() {
    this.#removeCommandBehavior();
  }

  #removeCommandBehavior() {
    this.#listeners?.abort();
    this.#listeners = undefined;
  }

  #onCommand = (event: Event) => {
    if (!event.defaultPrevented) {
      this.invoke();
    }
  };

  /** Dispatches the configured command for controls that handle their own activation. */
  invoke() {
    if (this.host.readOnly || this.host.disabled || !this.host.command) {
      return false;
    }

    const target = this.target;
    if (!target) {
      console.warn(
        'commandForElement',
        this.host.commandForElement || this.host.getAttribute('commandfor'),
        'not found'
      );
      return false;
    }

    target.dispatchEvent(
      new globalThis.CommandEvent('command', { command: this.host.command, source: this.host, cancelable: true })
    );
    return true;
  }

  get target(): HTMLElement | null {
    if (this.host.commandForElement) {
      return this.host.commandForElement;
    }

    const id = this.host.getAttribute('commandfor');
    if (!id) {
      return null;
    }

    return getFlattenedDOMTree(this.host.getRootNode() as HTMLElement).find(el => el.id === id) ?? null;
  }
}
