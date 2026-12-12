// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { attachInternals } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type Active = ReactiveElement & { disabled: boolean; _internals?: ElementInternals };

export class StateActiveController<T extends Active> implements ReactiveController {
  #listeners?: AbortController;

  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);
    this.#listeners?.abort();
    const { signal } = (this.#listeners = new AbortController());
    this.host.addEventListener('keydown', this.#onActive as EventListener, { signal });
    this.host.addEventListener('mousedown', this.#onActive as EventListener, { signal });
    this.host.addEventListener('keyup', this.#onInactive, { signal });
    this.host.addEventListener('blur', this.#onInactive, { signal });
    this.host.addEventListener('mouseup', this.#onInactive, { signal });
  }

  hostDisconnected() {
    this.#listeners?.abort();
    this.#listeners = undefined;
  }

  #onActive = (event: KeyboardEvent | PointerEvent) => {
    if (!this.host.disabled && this.#isValidActiveEvent(event)) {
      this.host._internals!.states.add('active');
    }

    if (event instanceof KeyboardEvent && event.code === 'Space' && event.target === this.host) {
      event.preventDefault();
    }
  };

  #onInactive = () => {
    this.host._internals!.states.delete('active');
  };

  #isValidActiveEvent(event: KeyboardEvent | PointerEvent) {
    return event instanceof KeyboardEvent ? event.code === 'Space' || event.code === 'Enter' : true;
  }
}
