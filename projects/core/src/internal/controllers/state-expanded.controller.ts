// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';

/**
 * Adds expanded support for interactive custom elements including CSS State psuedo-selector :state(expanded) and aria-expanded.
 * https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/states
 * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-expanded
 */
export function stateExpanded<T extends StateExpandedControllerHost>(
  config?: (host: T) => StateExpandedControllerConfig
): ClassDecorator {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  return (target: Function & { addInitializer?: (initializer: (host: T) => void) => void }) => {
    target.addInitializer?.(host => new StateExpandedController(host, config ? () => config(host) : undefined));
  };
}

export interface StateExpandedControllerConfig {
  /** Whether to expose expanded ARIA and CSS state. Defaults to !host.readOnly. */
  readonly isExpandable?: boolean;
}

interface StateExpandedControllerHost extends ReactiveElement {
  expanded: boolean;
  readOnly?: boolean;
  _internals?: ElementInternals;
}

export class StateExpandedController implements ReactiveController {
  constructor(
    private readonly host: StateExpandedControllerHost,
    private readonly getConfig?: () => StateExpandedControllerConfig
  ) {
    this.host.addController(this);
  }

  get #isExpandable() {
    return this.getConfig?.().isExpandable ?? !this.host.readOnly;
  }

  hostConnected() {
    attachInternals(this.host);
  }

  hostUpdated() {
    if (this.host.expanded !== null && this.host.expanded !== undefined) {
      this.host._internals!.ariaExpanded = `${this.host.expanded}`;
    }

    if (this.host.expanded) {
      this.host._internals!.states.add('expanded');
    } else {
      this.host._internals!.states.delete('expanded');
    }

    if (!this.#isExpandable) {
      this.host._internals!.ariaExpanded = null;
      this.host._internals!.states.delete('expanded');
    }
  }
}
