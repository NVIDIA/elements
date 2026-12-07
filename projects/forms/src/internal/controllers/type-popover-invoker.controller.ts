// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ButtonFormControlMixinInstance } from '../types/button.js';
import { getFlattenedDOMTree, getHostAnchor } from '../utils.js';
import { getPopoverInterest } from './popover-interest.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type InterestEvent = Event & { source: HTMLElement };

type PopoverInvokerHost = ReactiveElement &
  Pick<
    ButtonFormControlMixinInstance,
    'disabled' | 'readOnly' | 'interestForElement' | 'popoverTargetElement' | 'popoverTargetAction'
  >;

interface PopoverInterest {
  target: HTMLElement;
  timer?: ReturnType<typeof setTimeout>;
  listeners: AbortController;
  phase: 'pending' | 'open' | 'activated' | 'dismissed';
  pointerUp?: ReturnType<typeof setTimeout>;
}

function getInterestDelay(source: HTMLElement, target: HTMLElement, phase: 'start' | 'end') {
  const property = `interest-delay-${phase}`;
  const sourceDelay = getComputedStyle(source).getPropertyValue(property).trim();
  const targetStyle = getComputedStyle(target);
  const targetDelay = targetStyle.getPropertyValue(property).trim();
  const legacyDelay = phase === 'start' ? targetStyle.getPropertyValue('--_nve-interest-delay-start').trim() : '';
  const delay = [sourceDelay, legacyDelay, targetDelay].find(value => value.endsWith('s'));
  if (!delay) return 500;
  return parseFloat(delay) * (delay.endsWith('ms') ? 1 : 1000);
}

export class TypePopoverInvokerController implements ReactiveController {
  #inferredInterestForElement: HTMLElement | null = null;
  #popoverInterest: ReturnType<typeof getPopoverInterest>;
  #activePopover?: PopoverInterest;

  constructor(private host: PopoverInvokerHost) {
    this.host.addController(this);
  }

  hostConnected() {
    this.host.addEventListener('mouseenter', this.#onInterest);
    this.host.addEventListener('mouseleave', this.#onLoseInterest);
    this.host.addEventListener('focus', this.#onInterest);
    this.host.addEventListener('blur', this.#onLoseInterest);
    this.host.addEventListener('pointerenter', this.#onPointerEnter);
    this.host.addEventListener('pointerleave', this.#onPointerLeave);
    this.host.addEventListener('click', this.#onClick);
  }

  hostUpdated() {
    this.#syncPopoverInterest();
    const active = this.#activePopover;
    if (active && (this.host.disabled || this.host.readOnly || active.target !== this.#getInterestForElement())) {
      this.#finishInterest(active);
    }
  }

  hostDisconnected() {
    this.host.removeEventListener('mouseenter', this.#onInterest);
    this.host.removeEventListener('mouseleave', this.#onLoseInterest);
    this.host.removeEventListener('focus', this.#onInterest);
    this.host.removeEventListener('blur', this.#onLoseInterest);
    this.host.removeEventListener('pointerenter', this.#onPointerEnter);
    this.host.removeEventListener('pointerleave', this.#onPointerLeave);
    this.host.removeEventListener('click', this.#onClick);
    this.#popoverInterest?.unlink(this.host);
    this.#popoverInterest = undefined;
    if (this.#activePopover) this.#finishInterest(this.#activePopover);
  }

  #syncPopoverInterest() {
    const behavior = getPopoverInterest(this.host.interestForElement);
    if (behavior !== this.#popoverInterest) {
      this.#popoverInterest?.unlink(this.host);
      this.#popoverInterest = behavior;
    }
    behavior?.link(this.host);
    return behavior;
  }

  #onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    this.#syncPopoverInterest()?.enter(this.host);
  };

  #onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    this.#popoverInterest?.leave(this.host);
  };

  #onInterest = (event: Event) => {
    if (!this.#canGainInterest(event)) return;
    const target = this.#getInterestForElement();
    if (!target || getPopoverInterest(target)) return;
    const active = this.#activePopover;
    if (active?.target === target) {
      if (active.phase !== 'pending') clearTimeout(active.timer);
      return;
    }
    if (this.host.popoverTargetElement?.matches(':popover-open')) return;
    if (target.hasAttribute('popover')) this.#scheduleOpen(target);
    else this.#dispatchInterestEvent(target, 'interest');
  };

  #canGainInterest(event: Event) {
    return (
      !this.host.disabled && !this.host.readOnly && (event.type !== 'focus' || this.host.matches(':focus-visible'))
    );
  }

  #onLoseInterest = () => {
    const active = this.#activePopover;
    if (active) {
      this.#scheduleClose(active);
    } else {
      const target = this.#getInterestForElement();
      if (target && !getPopoverInterest(target) && !target.hasAttribute('popover')) {
        this.#dispatchInterestEvent(target, 'loseinterest');
      }
    }
  };

  #onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || this.host.disabled) return;

    const { popoverTargetElement } = this.host;
    if (popoverTargetElement && this.#invokePopover(popoverTargetElement)) {
      this.#endForActivation(popoverTargetElement);
    }
  };

  #invokePopover(popoverTargetElement: HTMLElement) {
    const action = this.host.popoverTargetAction;
    const handled = getPopoverInterest(popoverTargetElement)?.handleAction(action, this.host);
    if (action === 'hide') {
      const active = this.#activePopover;
      if (active?.target === popoverTargetElement && active.phase === 'pending') this.#clearInterest(active);
      popoverTargetElement.hidePopover();
      return false;
    }
    if (handled) return true;
    if (action === 'toggle' && this.#wasDismissedByInvoker(popoverTargetElement)) return false;

    const source = getHostAnchor(popoverTargetElement, this.host);
    if (action === 'show') {
      popoverTargetElement.showPopover({ source });
    } else {
      popoverTargetElement.togglePopover({ source });
    }

    return popoverTargetElement.matches(':popover-open');
  }

  #endForActivation(popover: HTMLElement) {
    const active = this.#activePopover;
    if (active) {
      if (active.target === popover) this.#activate(active);
      else this.#finishInterest(active);
    } else {
      const target = this.#getInterestForElement();
      if (target && target !== popover && !getPopoverInterest(target))
        this.#dispatchInterestEvent(target, 'loseinterest');
    }
  }

  #wasDismissedByInvoker(target: HTMLElement) {
    const active = this.#activePopover;
    return active?.target === target && active.phase === 'dismissed';
  }

  #scheduleOpen(target: HTMLElement) {
    if (target.matches(':popover-open')) return;
    if (this.#activePopover) this.#finishInterest(this.#activePopover);
    const active: PopoverInterest = { target, listeners: new AbortController(), phase: 'pending' };
    this.#activePopover = active;
    this.#listenForActivation(active);
    const delay = getInterestDelay(this.host, target, 'start');
    if (delay > 0) active.timer = setTimeout(() => this.#open(active), delay);
    else this.#open(active);
  }

  #listenForActivation(active: PopoverInterest) {
    const { target, listeners } = active;
    const options = { signal: listeners.signal };
    target.addEventListener(
      'beforetoggle',
      event => {
        if (event.newState !== 'closed') return;
        if (active.pointerUp === undefined) this.#clearInterest(active);
        else active.phase = 'dismissed';
      },
      options
    );
    target.addEventListener(
      'command',
      event => {
        if (event instanceof CommandEvent) this.#onCommand(event, active);
      },
      { ...options, capture: true }
    );
  }

  #onCommand(event: CommandEvent, active: PopoverInterest) {
    const { command, source } = event;
    if (command === 'toggle-popover' && source === this.host && this.#wasDismissedByInvoker(active.target)) {
      event.preventDefault();
      return;
    }
    queueMicrotask(() => {
      if (event.defaultPrevented || this.#activePopover !== active) return;
      if (command === 'hide-popover') this.#clearInterest(active);
      if ((command === 'show-popover' || command === 'toggle-popover') && active.target.matches(':popover-open')) {
        this.#activate(active);
      }
    });
  }

  #activate(active: PopoverInterest) {
    if (active.phase === 'pending') this.#clearInterest(active);
    else active.phase = 'activated';
  }

  #open(active: PopoverInterest) {
    const { target } = active;
    if (this.#canOpen(active) && this.#dispatchInterestEvent(target, 'interest') && this.#canOpen(active)) {
      target.showPopover({ source: this.host });
      if (this.#activePopover === active && target.matches(':popover-open')) {
        active.phase = 'open';
        this.#listenForInterestLoss(active);
        return;
      }
    }
    this.#clearInterest(active);
  }

  #canOpen(active: PopoverInterest) {
    const { target } = active;
    return (
      this.#activePopover === active &&
      this.host.isConnected &&
      !this.host.disabled &&
      !this.host.readOnly &&
      target.isConnected &&
      target.hasAttribute('popover') &&
      !target.matches(':popover-open') &&
      target === this.#getInterestForElement() &&
      !getPopoverInterest(target)
    );
  }

  #listenForInterestLoss(active: PopoverInterest) {
    const { target, listeners } = active;
    const options = { signal: listeners.signal };
    const retain = () => clearTimeout(active.timer);
    const leave = () => this.#scheduleClose(active);
    target.addEventListener('mouseenter', retain, options);
    target.addEventListener('mouseleave', leave, options);
    target.addEventListener('focusin', retain, options);
    target.addEventListener('focusout', leave, options);
    this.host.addEventListener('pointerup', () => this.#recordPointerActivation(active), options);
    if (this.host.shadowRoot) {
      this.host.addEventListener('keydown', event => this.#tabIntoPopover(event, target), options);
    }
  }

  #tabIntoPopover(event: KeyboardEvent, target: HTMLElement) {
    if (event.defaultPrevented || event.key !== 'Tab' || event.shiftKey || !target.matches(':popover-open')) return;

    // Chromium skips the popover in sequential focus navigation when the source owns a shadow root.
    for (const item of getFlattenedDOMTree(target)) {
      if (item.tabIndex < 0) continue;
      item.focus();
      if (item.matches(':focus-within')) {
        event.preventDefault();
        return;
      }
    }
  }

  #recordPointerActivation(active: PopoverInterest) {
    // Native light dismissal can close the popover before click reaches a custom invoker.
    clearTimeout(active.pointerUp);
    active.pointerUp = setTimeout(() => {
      active.pointerUp = undefined;
      if (active.phase === 'dismissed') this.#finishInterest(active);
    });
  }

  #scheduleClose(active: PopoverInterest) {
    if (active.phase === 'pending') {
      if (!this.host.matches(':hover, :focus-visible')) this.#clearInterest(active);
      return;
    }
    clearTimeout(active.timer);
    active.timer = setTimeout(
      () => {
        if (!this.host.matches(':hover, :focus-visible') && !active.target.matches(':hover, :focus-within')) {
          this.#finishInterest(active);
        }
      },
      getInterestDelay(this.host, active.target, 'end')
    );
  }

  #finishInterest(active: PopoverInterest) {
    this.#clearInterest(active);
    if (active.phase === 'pending') return;
    const shouldHide = this.#dispatchInterestEvent(active.target, 'loseinterest');
    if (shouldHide && active.phase === 'open' && active.target.matches(':popover-open')) active.target.hidePopover();
  }

  #clearInterest(active: PopoverInterest) {
    clearTimeout(active.timer);
    clearTimeout(active.pointerUp);
    active.listeners.abort();
    if (this.#activePopover === active) this.#activePopover = undefined;
  }

  #dispatchInterestEvent(target: HTMLElement, type: 'interest' | 'loseinterest') {
    const InterestEventConstructor = (
      globalThis as typeof globalThis & {
        InterestEvent?: new (type: string, init: EventInit & { source: HTMLElement }) => InterestEvent;
      }
    ).InterestEvent;
    const init = { cancelable: true, source: this.host };
    const event = InterestEventConstructor
      ? new InterestEventConstructor(type, init)
      : Object.assign(new Event(type, init), { source: this.host });
    return target.dispatchEvent(event);
  }

  #getInterestForElement() {
    const { interestForElement } = this.host;
    if (
      this.host.getAttribute('interestfor') ||
      (interestForElement && interestForElement !== this.#inferredInterestForElement)
    ) {
      this.#inferredInterestForElement = null;
      return interestForElement;
    }

    const { popoverTargetElement } = this.host;
    const inferredTarget = popoverTargetElement?.popover === 'hint' ? popoverTargetElement : null;
    this.#inferredInterestForElement = inferredTarget;
    if (interestForElement !== inferredTarget) this.host.interestForElement = inferredTarget;
    return inferredTarget;
  }
}
