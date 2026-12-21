// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import { endOfScrollBox } from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';

import type { LegacyDecoratorTarget } from '../types/index.js';

/**
 * Adds active scroll state detection
 */
export function stateScroll<T extends Scroll>(): ClassDecorator {
  return (target: LegacyDecoratorTarget) =>
    target.addInitializer!((instance: T) => new StateScrollController(instance));
}

export interface StateScrollConfig {
  target?: HTMLElement;
  scrollOffset?: number;
}

export type Scroll = ReactiveElement & {
  _internals?: ElementInternals;
  stateScrollConfig?: StateScrollConfig;
};

export class StateScrollController<T extends Scroll> implements ReactiveController {
  #activeTarget?: HTMLElement;
  #targetListeners?: AbortController;
  #scrollEndTimeout?: ReturnType<typeof setTimeout>;

  get #target(): HTMLElement {
    const target = this.host.stateScrollConfig?.target;
    return target ? target : this.host;
  }

  get #offset() {
    return this.host.stateScrollConfig?.scrollOffset ?? 0;
  }

  constructor(private host: T) {
    this.host.addController(this);
  }

  async hostConnected() {
    await this.host.updateComplete;
    if (!this.host.isConnected) return;
    attachInternals(this.host);
    this.#syncTarget();
  }

  hostUpdated() {
    if (this.host.isConnected) this.#syncTarget();
  }

  hostDisconnected() {
    this.#removeTargetListeners();
  }

  #syncTarget() {
    const target = this.#target;
    if (this.#activeTarget === target) {
      this.#startScroll();
      return;
    }

    this.#removeTargetListeners();
    this.#activeTarget = target;
    this.#targetListeners = new AbortController();
    this.#activeTarget.addEventListener('scrollend', this.#onScrollEnd, { signal: this.#targetListeners.signal });
    this.#startScroll();
  }

  #onScrollEnd = () => {
    this.#cancelScrollEnd();
    // Keep brief scroll bursts in one state to reduce repeated style invalidation.
    if (this.host._internals!.states.has('scrolling')) {
      this.#scrollEndTimeout = setTimeout(() => {
        this.#scrollEndTimeout = undefined;
        this.host._internals!.states.delete('scrolling');
      }, 100);
    }
    this.#startScroll();

    if (this.#activeTarget && endOfScrollBox(this.#activeTarget, this.#offset)) {
      this.host.dispatchEvent(new CustomEvent('scrollboxend', { bubbles: true, composed: true }));
    }
  };

  #onScroll = () => {
    this.#cancelScrollEnd();
    const states = this.host._internals!.states;
    if (!states.has('scrolling')) states.add('scrolling');
  };

  #cancelScrollEnd() {
    if (this.#scrollEndTimeout !== undefined) {
      clearTimeout(this.#scrollEndTimeout);
      this.#scrollEndTimeout = undefined;
    }
  }

  #startScroll() {
    if (!this.#activeTarget || !this.#targetListeners) return;
    this.#activeTarget.addEventListener('scroll', this.#onScroll, {
      once: true,
      signal: this.#targetListeners.signal
    });
  }

  #removeTargetListeners() {
    this.#cancelScrollEnd();
    this.#targetListeners?.abort();
    this.#targetListeners = undefined;
    this.#activeTarget = undefined;
    const states = this.host._internals?.states;
    if (states?.has('scrolling')) states.delete('scrolling');
  }
}
