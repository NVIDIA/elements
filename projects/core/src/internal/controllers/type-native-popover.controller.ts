// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';
import { clickOutsideElementBounds, generateId } from '../utils/dom.js';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { focusElement } from '../utils/focus.js';
import {
  getHostAnchor,
  getHostTrigger,
  handledNoncancelablePopoverCommands,
  hasOpenPopover
} from './type-native-popover.utils.js';
import type { PopoverType } from '../types/index.js';

export interface NativePopover extends ReactiveElement {
  anchor?: HTMLElement | string;
  closeTimeout?: number;
  popoverType?: PopoverType;
  modal?: boolean;
  popoverDismissible?: boolean;
  _internals?: ElementInternals;

  /** @deprecated */
  trigger?: HTMLElement | string;
  /** @deprecated */
  openDelay?: number;
  /** @deprecated */
  behaviorTrigger?: boolean;
}

/**
 * https://open-ui.org/components/popup.research.explainer
 */
export class TypeNativePopoverController<T extends NativePopover> implements ReactiveController {
  get #hasNativeTrigger() {
    const root = this.host.getRootNode() as HTMLElement;
    const id = CSS.escape(this.host.id);
    return root.querySelector(`[popovertarget="${id}"], [commandfor="${id}"], [interestfor="${id}"]`) !== null;
  }

  constructor(private host: T) {
    this.host.addController(this);

    const showPopover = this.host.showPopover;
    this.host.showPopover = (options?: ShowPopoverOptions) => {
      if (this.host.isConnected) {
        // provide legacy fallback for source anchor or trigger if not provided, this can happen if the popover is dynamically created in the DOM without the use of the standard popover api or legacy trigger based api
        let source: HTMLElement | Element | null = options?.source ?? null;
        if (!source) {
          if (this.host.anchor) {
            source = getHostAnchor(this.host);
          } else if (this.host.trigger) {
            source = getHostTrigger(this.host, this.host.trigger);
          } else {
            source = globalThis.document.activeElement;
          }
        }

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
    this.#updateLegacyTriggers();
    this.#setupLegacyTriggers(); // eslint-disable-line @typescript-eslint/no-floating-promises
    this.#setupModalLightDismiss();
    this.host.inert = this.host.matches(':not(:popover-open)') && this.#hasNativeTrigger;

    this.host.addEventListener('beforetoggle', this.#onBeforeToggle);
    this.host.addEventListener('toggle', this.#onToggle as EventListener);
    this.host.addEventListener('command', this.#onCommand);
    this.host.addEventListener('interest', this.#onInterest);
  }

  #receivingInterest = false;
  #openedOnInterest = false;
  #closeTimeout: ReturnType<typeof setTimeout> | null = null;
  #observers: MutationObserver[] = [];
  #previousLegacyTrigger: HTMLButtonElement | null = null;
  #hintTrigger: HTMLButtonElement | null = null;

  async hostUpdated() {
    this.host.popover = this.host.popoverType ?? null;
    this.#updateLegacyTriggers();
    if ('openDelay' in this.host) {
      const delay = this.host.openDelay;
      this.host.style.setProperty('--_nve-interest-delay-start', typeof delay === 'number' ? `${delay}ms` : null);
    }
  }

  hostDisconnected() {
    this.#observers.forEach(observer => observer.disconnect());
    this.#observers.length = 0;
    this.host.removeEventListener('beforetoggle', this.#onBeforeToggle);
    this.host.removeEventListener('toggle', this.#onToggle as EventListener);
    this.host.removeEventListener('command', this.#onCommand);
    this.host.removeEventListener('interest', this.#onInterest);
    this.host.removeEventListener('pointerdown', this.#onPointerDown);
    this.host.removeEventListener('pointerup', this.#onPointerUp);
    this.#removeHintTrigger();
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

  get #legacyHostTrigger(): HTMLElement | null {
    return this.host.trigger ? (getHostTrigger(this.host, this.host.trigger) as HTMLButtonElement) : null;
  }

  /**
   * @deprecated Legacy behavior that allows popovers to show as open by default when using the legacy trigger based api
   */
  async #setupLegacyTriggers() {
    await new Promise(r => requestAnimationFrame(r));

    // setup host hidden updates for legacy triggers
    const observer = new MutationObserver(() => {
      if (this.host.isConnected && !this.host.hidden && !this.host.matches(':popover-open')) {
        this.host.showPopover();
      }

      if (this.host.isConnected && this.host.hidden && this.host.matches(':popover-open')) {
        this.host.hidePopover();
      }
    });
    observer.observe(this.host, { attributes: true, attributeFilter: ['hidden'] });
    this.#observers.push(observer);

    // determine if popover is open by default
    if (this.host.isConnected && !this.#hasNativeTrigger && !this.host.hidden && !this.host.matches(':popover-open')) {
      this.host.popover = 'manual';
      this.host.showPopover();
    }
  }

  /**
   * @deprecated Legacy behavior that allows popovers to show as open by default when using the legacy trigger based api
   */
  #updateLegacyTriggers() {
    const trigger = this.#legacyHostTrigger as HTMLButtonElement;

    if (this.#previousLegacyTrigger && this.#previousLegacyTrigger !== trigger) {
      this.#clearLegacyTrigger(this.#previousLegacyTrigger);
    }

    if (this.#hintTrigger && this.#hintTrigger !== trigger) {
      this.#removeHintTrigger();
    }

    if (!trigger) {
      this.#previousLegacyTrigger = null;
      return;
    }

    if (this.host.popoverType === 'hint') {
      this.#setupHintTrigger(trigger);
    } else {
      this.#setupPopoverTargetTrigger(trigger);
    }
    this.#previousLegacyTrigger = trigger;
  }

  #setupHintTrigger(trigger: HTMLButtonElement) {
    if (this.#hintTrigger === trigger) return;

    trigger.addEventListener('mouseenter', this.#onHintMouseEnter);
    trigger.addEventListener('mouseleave', this.#onHintMouseLeave);
    trigger.addEventListener('focusout', this.#onHintMouseLeave);
    this.#hintTrigger = trigger;
  }

  #setupPopoverTargetTrigger(trigger: HTMLButtonElement) {
    this.#removeHintTrigger();
    this.host.id = this.host.id ? this.host.id : generateId();
    trigger.popoverTargetElement = this.host;
    trigger.setAttribute('popovertarget', this.host.id);
  }

  #clearLegacyTrigger(trigger: HTMLButtonElement) {
    trigger.popoverTargetElement = null;
    trigger.removeAttribute('popovertarget');
    if (this.#hintTrigger === trigger) {
      this.#removeHintTrigger();
    }
  }

  #removeHintTrigger() {
    this.#hintTrigger?.removeEventListener('mouseenter', this.#onHintMouseEnter);
    this.#hintTrigger?.removeEventListener('mouseleave', this.#onHintMouseLeave);
    this.#hintTrigger?.removeEventListener('focusout', this.#onHintMouseLeave);
    this.#hintTrigger = null;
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
    if (this.host.behaviorTrigger) {
      this.host.hidden = e.newState === 'closed';
    }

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

  #onHintMouseEnter = (e: MouseEvent) => {
    this.host.showPopover({ source: e.currentTarget as HTMLElement });
  };

  #onHintMouseLeave = () => {
    this.host.hidePopover();
  };
}
