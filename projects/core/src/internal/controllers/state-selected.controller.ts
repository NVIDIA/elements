// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';

import type { LegacyDecoratorTarget } from '../types/index.js';

/**
 * Adds selected support for interactive custom elements including CSS State psuedo-selector :state(selected) and aria-selected.
 * https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/states
 * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-selected
 */
export function stateSelected<T extends Selected>(): ClassDecorator {
  return (target: LegacyDecoratorTarget) =>
    target.addInitializer!((instance: T) => new StateSelectedController(instance));
}

export type Selected = ReactiveElement & { selected: boolean; readOnly?: boolean; _internals?: ElementInternals };

export class StateSelectedController<T extends Selected> implements ReactiveController {
  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);
  }

  hostUpdated() {
    const { selected } = this.host;
    const internals = this.host._internals!;

    if (selected) {
      internals.states.add('selected');
    } else {
      internals.states.delete('selected');
    }

    if (selected === null || selected === undefined || internals.states.has('anchor')) {
      internals.ariaSelected = null;
    } else {
      internals.ariaSelected = `${selected}`;
    }
  }
}
