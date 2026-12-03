// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFixture, removeFixture } from '@internals/testing';

import { StateCurrentController } from './state-current.controller.js';
import type { ReactiveController } from './types.js';

class StateCurrentControllerTestElement extends HTMLElement {
  static formAssociated = true;

  current?: string | null;
  readOnly = false;
  _internals?: ElementInternals;
  #controllers = new Set<ReactiveController>();

  constructor() {
    super();
    new StateCurrentController(this);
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

if (!customElements.get('state-current-controller-test-element')) {
  customElements.define('state-current-controller-test-element', StateCurrentControllerTestElement);
}

describe('StateCurrentController', () => {
  let element: StateCurrentControllerTestElement;
  let fixture: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture(
      html`<state-current-controller-test-element></state-current-controller-test-element>`
    );
    element = fixture.querySelector<StateCurrentControllerTestElement>('state-current-controller-test-element')!;
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should sync current aria and custom state', () => {
    element.current = 'page';
    element.sync();

    expect(element._internals!.ariaCurrent).toBe('page');
    expect(element.matches(':state(current)')).toBe(true);

    element.current = null;
    element.sync();

    expect(element._internals!.ariaCurrent).toBe(null);
    expect(element.matches(':state(current)')).toBe(false);
  });

  it('should retain current custom state and suppress host aria-current for anchor hosts', () => {
    element._internals!.states.add('anchor');

    element.current = 'page';
    element.sync();

    expect(element._internals!.ariaCurrent).toBe(null);
    expect(element.matches(':state(current)')).toBe(true);

    element.current = null;
    element.sync();

    expect(element.matches(':state(current)')).toBe(false);
  });
});
