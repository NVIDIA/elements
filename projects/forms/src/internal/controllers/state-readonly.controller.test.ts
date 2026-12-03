// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, removeFixture } from '@internals/testing';

import { StateReadOnlyController } from './state-readonly.controller.js';
import type { ReactiveController } from './types.js';

class StateReadOnlyControllerTestElement extends HTMLElement {
  static formAssociated = true;

  readOnly = false;
  _internals?: ElementInternals;
  #controllers = new Set<ReactiveController>();

  constructor() {
    super();
    new StateReadOnlyController(this);
  }

  addController(controller: ReactiveController) {
    this.#controllers.add(controller);
  }

  connectedCallback() {
    this.#controllers.forEach(controller => controller.hostConnected?.());
  }

  sync() {
    this.#controllers.forEach(controller => controller.hostUpdated?.());
  }
}

if (!customElements.get('state-readonly-controller-test-element')) {
  customElements.define('state-readonly-controller-test-element', StateReadOnlyControllerTestElement);
}

describe('StateReadOnlyController', () => {
  let element: StateReadOnlyControllerTestElement;
  let fixture: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture(
      html`<state-readonly-controller-test-element></state-readonly-controller-test-element>`
    );
    element = fixture.querySelector<StateReadOnlyControllerTestElement>('state-readonly-controller-test-element')!;
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should clear optional aria mirrors and states while readonly', () => {
    expect(element.matches(':state(readonly)')).toBe(false);
    element.readOnly = true;
    element.sync();
    expect(element.matches(':state(readonly)')).toBe(true);
  });
});
