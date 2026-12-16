// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import type { PopoverType } from '../types/index.js';
import { generateId } from '../utils/dom.js';
import { getHostTrigger, hasNativePopoverTrigger } from './type-native-popover.utils.js';

export interface LegacyPopoverProperties {
  /** @deprecated */
  trigger?: HTMLElement | string;
  /** @deprecated */
  openDelay?: number;
  /** @deprecated */
  behaviorTrigger?: boolean;
}

type LegacyPopover = ReactiveElement & LegacyPopoverProperties & { popoverType?: PopoverType };

export class TypeLegacyPopoverController implements ReactiveController {
  #setupFrame?: number;
  #visibilityObserver?: MutationObserver;
  #previousTrigger: HTMLButtonElement | null = null;
  #hintTrigger: HTMLButtonElement | null = null;

  constructor(private host: LegacyPopover) {
    host.addController(this);
  }

  get trigger() {
    return this.host.trigger ? getHostTrigger(this.host, this.host.trigger) : null;
  }

  async hostConnected() {
    await this.host.updateComplete;
    if (!this.host.isConnected) return;

    this.#updateLegacyTriggers();
    this.host.addEventListener('toggle', this.#onToggle as EventListener);
    this.#setupFrame ??= requestAnimationFrame(this.#setupLegacyTriggers);
  }

  hostUpdated() {
    this.#updateLegacyTriggers();
    if ('openDelay' in this.host) {
      const delay = this.host.openDelay;
      this.host.style.setProperty('--_nve-interest-delay-start', typeof delay === 'number' ? `${delay}ms` : null);
    }
  }

  hostDisconnected() {
    if (this.#setupFrame !== undefined) cancelAnimationFrame(this.#setupFrame);
    this.#setupFrame = undefined;
    this.#visibilityObserver?.disconnect();
    this.#visibilityObserver = undefined;
    this.host.removeEventListener('toggle', this.#onToggle as EventListener);
    this.#removeHintTrigger();
  }

  #setupLegacyTriggers = () => {
    this.#setupFrame = undefined;
    this.#visibilityObserver = new MutationObserver(() => {
      const { host } = this;
      if (!host.isConnected || host.matches(':popover-open') !== host.hidden) return;
      if (host.hidden) host.hidePopover();
      else host.showPopover();
    });
    this.#visibilityObserver.observe(this.host, { attributes: true, attributeFilter: ['hidden'] });

    // Legacy popovers open by default when no invoker or hidden attribute exists.
    if (!hasNativePopoverTrigger(this.host) && !this.host.hidden && !this.host.matches(':popover-open')) {
      this.host.popover = 'manual';
      this.host.showPopover();
    }
  };

  #updateLegacyTriggers() {
    const trigger = this.trigger;
    if (this.#previousTrigger !== trigger) {
      if (this.#previousTrigger) {
        this.#previousTrigger.popoverTargetElement = null;
        this.#previousTrigger.removeAttribute('popovertarget');
      }
      this.#removeHintTrigger();
      this.#previousTrigger = trigger;
    }
    if (!trigger) return;

    if (this.host.popoverType === 'hint') {
      this.#setupHintTrigger(trigger);
    } else {
      this.#setupPopoverTargetTrigger(trigger);
    }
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
    this.host.id ||= generateId();
    trigger.popoverTargetElement = this.host;
    trigger.setAttribute('popovertarget', this.host.id);
  }

  #removeHintTrigger() {
    this.#hintTrigger?.removeEventListener('mouseenter', this.#onHintMouseEnter);
    this.#hintTrigger?.removeEventListener('mouseleave', this.#onHintMouseLeave);
    this.#hintTrigger?.removeEventListener('focusout', this.#onHintMouseLeave);
    this.#hintTrigger = null;
  }

  #onToggle = (event: ToggleEvent) => {
    if (this.host.behaviorTrigger) this.host.hidden = event.newState === 'closed';
  };

  #onHintMouseEnter = (event: MouseEvent) => {
    this.host.showPopover({ source: event.currentTarget as HTMLElement });
  };

  #onHintMouseLeave = () => {
    this.host.hidePopover();
  };
}
