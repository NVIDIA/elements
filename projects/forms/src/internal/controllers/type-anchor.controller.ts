// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { removeEmptyTextNode, toggleState } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type AnchorBehaviorHost = ReactiveElement & {
  current?: string | null;
  disabled?: boolean;
  selected?: boolean | null;
  _internals?: ElementInternals;
};

function getAssignedAnchor(slot: HTMLSlotElement | null | undefined) {
  return slot?.assignedElements().find(element => element instanceof HTMLAnchorElement);
}

export class TypeAnchorController<T extends AnchorBehaviorHost> implements ReactiveController {
  #anchorClickTarget: HTMLElement | null = null;
  #anchorCurrentTarget: HTMLAnchorElement | null = null;

  constructor(private host: T) {
    this.host.addController(this);
  }

  get readOnly() {
    return this.host._internals?.states.has('anchor') ?? false;
  }

  hostUpdated() {
    if (!this.host.isConnected) return;

    const slottedAnchor = this.#assignSlottedAnchor();
    const { parentElement } = this.host;
    const parentAnchor = parentElement instanceof HTMLAnchorElement ? parentElement : null;

    if (parentAnchor) {
      parentAnchor.style.textDecoration = 'none';
      this.host.style.cursor = 'pointer';
    }

    const anchor = slottedAnchor ?? parentAnchor;
    toggleState(this.host._internals!, 'anchor', Boolean(anchor));
    this.#setAnchorClickTarget(anchor);
    this.#syncAnchorCurrent(anchor);
  }

  hostDisconnected() {
    this.#setAnchorClickTarget(null);
    this.#syncAnchorCurrent(null);
  }

  #syncAnchorCurrent(anchor: HTMLAnchorElement | null) {
    const { current, selected } = this.host;
    const target = (current || selected) && !this.host.hasAttribute('readonly') ? anchor : null;

    if (this.#anchorCurrentTarget !== target) {
      this.#anchorCurrentTarget?.removeAttribute('aria-current');
      this.#anchorCurrentTarget = target;
    }

    const ariaCurrent = current ?? 'page';
    if (target && target.ariaCurrent !== ariaCurrent) {
      target.ariaCurrent = ariaCurrent;
    }
  }

  #assignSlottedAnchor() {
    const { shadowRoot } = this.host;
    const anchorSlot = shadowRoot?.querySelector<HTMLSlotElement>('slot[name=anchor]');
    const namedAnchor = getAssignedAnchor(anchorSlot);
    if (namedAnchor) return namedAnchor;

    const defaultSlot = shadowRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
    const anchor = getAssignedAnchor(defaultSlot);
    if (anchor && anchorSlot && anchor.slot !== 'anchor') {
      anchor.slot = 'anchor';
      defaultSlot?.assignedNodes().forEach(removeEmptyTextNode);
    }
    return anchor;
  }

  #setAnchorClickTarget(anchor: HTMLElement | null) {
    if (anchor === this.#anchorClickTarget) return;
    this.#anchorClickTarget?.removeEventListener('click', this.#onAnchorClick);
    this.#anchorClickTarget = anchor;
    anchor?.addEventListener('click', this.#onAnchorClick);
  }

  #onAnchorClick = (event: Event) => {
    if (this.host.disabled) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
}
