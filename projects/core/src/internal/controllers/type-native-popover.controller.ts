// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';

import type { PopoverType } from '../types/index.js';
import { clickOutsideElementBounds } from '../utils/dom.js';
import { focusElement } from '../utils/focus.js';
import { TypeLegacyPopoverController, type LegacyPopoverProperties } from './type-legacy-popover.controller.js';
import {
  getHostAnchor,
  handledNoncancelablePopoverCommands,
  hasNativePopoverTrigger,
  hasOpenPopover
} from './type-native-popover.utils.js';

export interface NativePopover extends ReactiveElement, LegacyPopoverProperties {
  anchor?: HTMLElement | string;
  closeTimeout?: number;
  popoverType?: PopoverType;
  modal?: boolean;
  popoverDismissible?: boolean;
  _internals?: ElementInternals;
}

/**
 * https://open-ui.org/components/popup.research.explainer
 */
export class TypeNativePopoverController<T extends NativePopover> implements ReactiveController {
  constructor(private host: T) {
    // Synchronize legacy visibility before publishing open and close events.
    const legacy = new TypeLegacyPopoverController(this.host);
    this.host.addController(this);

    const showPopover = this.host.showPopover;
    this.host.showPopover = (options?: ShowPopoverOptions) => {
      if (this.host.isConnected) {
        const source =
          options?.source ??
          (this.host.anchor ? getHostAnchor(this.host) : (legacy.trigger ?? globalThis.document.activeElement));
        showPopover.call(this.host, { source: source as HTMLElement });
      }
    };
  }

  async hostConnected() {
    attachInternals(this.host);
    this.host.popover = this.host.popoverType ?? null;
    await this.host.updateComplete;
    if (!this.host.isConnected) return;

    this.host.setAttribute('nve-popover', '');
    this.#setupModalLightDismiss();
    this.host.inert = this.host.matches(':not(:popover-open)') && hasNativePopoverTrigger(this.host);

    this.host.addEventListener('beforetoggle', this.#onBeforeToggle);
    this.host.addEventListener('toggle', this.#onToggle as EventListener);
    this.host.addEventListener('command', this.#onCommand);
    this.host.addEventListener('interest', this.#onInterest);
  }

  #receivingInterest = false;
  #openedOnInterest = false;
  #closeTimeout: ReturnType<typeof setTimeout> | null = null;

  async hostUpdated() {
    this.host.popover = this.host.popoverType ?? null;
  }

  hostDisconnected() {
    this.host.removeEventListener('beforetoggle', this.#onBeforeToggle);
    this.host.removeEventListener('toggle', this.#onToggle as EventListener);
    this.host.removeEventListener('command', this.#onCommand);
    this.host.removeEventListener('interest', this.#onInterest);
    this.host.removeEventListener('pointerdown', this.#onPointerDown);
    this.host.removeEventListener('pointerup', this.#onPointerUp);
    this.#openedOnInterest = false;
    this.#clearCloseTimeout();
  }

  #setCloseTimeout() {
    this.#clearCloseTimeout();
    if (this.host.closeTimeout) {
      this.#closeTimeout = setTimeout(() => this.host.hidePopover(), this.host.closeTimeout);
    }
  }

  #clearCloseTimeout() {
    if (this.#closeTimeout) {
      clearTimeout(this.#closeTimeout);
      this.#closeTimeout = null;
    }
  }

  #pointerdownWithinModal = false;

  #setupModalLightDismiss() {
    this.host.removeEventListener('pointerdown', this.#onPointerDown);
    this.host.removeEventListener('pointerup', this.#onPointerUp);
    this.host.addEventListener('pointerdown', this.#onPointerDown);
    this.host.addEventListener('pointerup', this.#onPointerUp);
  }

  #onBeforeToggle = (e: ToggleEvent) => {
    this.#openedOnInterest = e.newState === 'open' && this.#receivingInterest;

    if (e.newState === 'open') {
      this.host._internals!.states.add('transition-start');

      if (this.host.modal && this.host.inert) {
        // Native popover autofocus runs synchronously after beforetoggle.
        this.host.inert = false;
        setTimeout(() => {
          if (!this.host.matches(':popover-open')) this.host.inert = true;
        });
      }
    }
  };

  #onToggle = (e: ToggleEvent) => {
    if (e.newState === 'open' && this.host.closeTimeout) {
      this.#setCloseTimeout();
    }

    if (e.newState === 'closed') {
      this.#clearCloseTimeout();
    }

    this.host.inert = this.host.matches(':not(:popover-open)');

    if (e.oldState === 'open' && e.newState === 'open') return;

    this.#syncFocus(e);
    this.host.dispatchEvent(
      new CustomEvent(e.newState === 'open' ? 'open' : 'close', {
        bubbles: true,
        composed: true,
        detail: { trigger: e.source }
      })
    );
  };

  #syncFocus(event: ToggleEvent) {
    if (
      event.newState === 'open' &&
      this.host.modal &&
      !this.#openedOnInterest &&
      !this.host.matches(':is(:focus-within, :interest-target)')
    ) {
      focusElement(this.host);
    }
  }

  #onCommand = (event: Event) => {
    if (event.isTrusted || event.defaultPrevented || !(event instanceof CommandEvent)) return;
    const handler = handledNoncancelablePopoverCommands.get(event);
    if (handler && event.currentTarget === event.target && event.composedPath().includes(handler)) return;

    const { command, source } = event;
    switch (command) {
      case 'hide-popover':
        this.host.hidePopover();
        break;
      case 'show-popover':
        this.host.showPopover({ source: source as HTMLElement });
        break;
      case 'toggle-popover':
        this.host.togglePopover({ source: source as HTMLElement });
        break;
    }
  };

  #onInterest = (event: Event) => {
    if (event.isTrusted) return;
    // Custom invokers dispatch interest immediately before opening a preview.
    this.#receivingInterest = true;
    queueMicrotask(() => {
      this.#receivingInterest = false;
    });
  };

  #onPointerDown = (e: PointerEvent) => {
    if (this.host.modal && this.host.matches(':popover-open')) {
      this.#pointerdownWithinModal = clickOutsideElementBounds(e, this.host);
    }
  };

  #onPointerUp = (e: PointerEvent) => {
    if (
      this.#pointerdownWithinModal &&
      this.host.popoverDismissible &&
      this.host.modal &&
      this.host.matches(':popover-open') &&
      !hasOpenPopover(this.host) &&
      clickOutsideElementBounds(e, this.host)
    ) {
      this.host.hidePopover();
    }
  };
}
