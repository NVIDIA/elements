// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ButtonType } from '../types/button.js';
import { stopEvent } from '../utils.js';
import type { ReactiveController, ReactiveElement } from './types.js';

type SubmitHost = ReactiveElement & {
  disabled: boolean;
  form: HTMLFormElement | null | string;
  name?: string;
  readOnly: boolean;
  type?: ButtonType;
  value?: string;
};

function isActivationKey(event: KeyboardEvent) {
  return event.key === ' ' || event.key === 'Enter' || event.code === 'Space' || event.code === 'Enter';
}

export class TypeSubmitController<T extends SubmitHost> implements ReactiveController {
  #defaultType: ButtonType | undefined;
  #listeners?: AbortController;
  #submitter: HTMLButtonElement | undefined;
  #submitterListeners?: AbortController;
  #spacePressed = false;

  constructor(private host: T) {
    this.host.addController(this);
  }

  get defaultType() {
    return this.#defaultType;
  }

  hostUpdated() {
    this.#setButtonType();
    this.#removeSubmitBehavior();
    if (!this.host.readOnly && !this.host.disabled) {
      const { signal } = (this.#listeners = new AbortController());
      this.host.addEventListener('click', this.#onSubmitClick, { signal });
      this.host.addEventListener('keydown', this.#onSubmitKeydown, { signal });
      this.host.addEventListener('keypress', this.#onSubmitKeypress, { signal });
      this.host.addEventListener('keyup', this.#onSubmitKeyup, { signal });
      this.host.addEventListener('blur', this.#clearSpacePress, { signal });
    } else {
      this.#clearSpacePress();
    }
  }

  hostDisconnected() {
    this.#removeSubmitBehavior();
    this.#removeSubmitter();
    this.#clearSpacePress();
  }

  #setButtonType() {
    if (!this.host.type && !this.host.hasAttribute('type') && this.host.form instanceof HTMLFormElement) {
      this.#defaultType = 'submit';
    }
  }

  #removeSubmitBehavior() {
    this.#listeners?.abort();
    this.#listeners = undefined;
  }

  #clearSpacePress = () => {
    this.#spacePressed = false;
  };

  #onSubmitKeydown = (event: KeyboardEvent) => {
    if (event.isTrusted && event.target === this.host && event.key === ' ') {
      this.#spacePressed = this.host.matches(':focus');
    }
  };

  #onSubmitKeypress = (event: KeyboardEvent) => {
    // Chromium activates Enter on keypress. Clicking on keydown can redirect keypress to a newly focused control.
    if (event.isTrusted && event.target === this.host && event.key === 'Enter' && !event.defaultPrevented) {
      this.host.click();
    }
  };

  #onSubmitKeyup = (event: KeyboardEvent) => {
    if (!event.isTrusted) {
      // Keep the existing keyboard event behavior for programmatic callers.
      if (isActivationKey(event)) this.host.click();
      return;
    }
    if (event.key !== ' ' || event.target !== this.host) return;

    // Focus can move here while Space is still held on another control.
    const pressedHere = this.#spacePressed;
    this.#clearSpacePress();
    if (pressedHere && !event.defaultPrevented) this.host.click();
  };

  #onSubmitClick = (event: Event) => {
    if (this.host.disabled) {
      stopEvent(event);
      return;
    }

    if (this.host.type === 'submit' && this.host.form instanceof HTMLFormElement) {
      this.#requestSubmit(this.host.form);
    } else if (this.host.type === 'reset' && this.host.form instanceof HTMLFormElement) {
      this.host.form.reset();
    }
  };

  #requestSubmit(form: HTMLFormElement) {
    this.#removeSubmitter();
    this.#createSubmitter();
    const { signal } = (this.#submitterListeners = new AbortController());
    form.addEventListener('submit', this.#onSubmit, { once: true, signal });
    this.#submitter?.remove();
    form.appendChild(this.#submitter!);
    form.requestSubmit(this.#submitter);
  }

  #onSubmit = () => {
    const submitter = this.#submitter;
    this.#submitterListeners = undefined;
    setTimeout(() => {
      submitter?.remove();
      if (this.#submitter === submitter) {
        this.#submitter = undefined;
      }
    }, 0);
  };

  #createSubmitter() {
    if (!this.#submitter) {
      this.#submitter = globalThis.document.createElement('button');
      this.#submitter.type = 'submit';
      this.#submitter.style.display = 'none';
    }

    this.#submitter.name = this.host.name ?? '';
    this.#submitter.value = this.host.value ?? '';
  }

  #removeSubmitter() {
    this.#submitterListeners?.abort();
    this.#submitterListeners = undefined;
    this.#submitter?.remove();
    this.#submitter = undefined;
  }
}
