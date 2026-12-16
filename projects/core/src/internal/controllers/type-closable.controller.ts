// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement } from 'lit';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';

export type TypeClosable = ReactiveElement & { closable: boolean };

/**
 * Controller for enabling closable behavior for elements.
 */
export class TypeClosableController<T extends TypeClosable> implements ReactiveController {
  constructor(private host: T) {
    this.host.addController(this);
  }

  hostConnected() {
    attachInternals(this.host);

    this.host.addEventListener('command', () => {
      this.host.hidden = true;
      this.#dispatchEvent();
    });
  }

  close() {
    if (this.host.closable) {
      this.#dispatchEvent();
    }
  }

  #dispatchEvent() {
    this.host.dispatchEvent(new CustomEvent('close', { bubbles: true, composed: true }));
  }
}
