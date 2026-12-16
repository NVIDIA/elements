// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators/custom-element.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';
import { TypeLegacyPopoverController } from './type-legacy-popover.controller.js';

@customElement('type-legacy-popover-controller-test-element')
class TypeLegacyPopoverControllerTestElement extends LitElement {
  constructor() {
    super();
    new TypeLegacyPopoverController(this);
  }
}

describe(TypeLegacyPopoverController, () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('should cancel visibility setup on disconnect and observe the host once after reattachment', async () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    fixture = await createFixture(html`
      <type-legacy-popover-controller-test-element
        hidden
        popover="manual"></type-legacy-popover-controller-test-element>
    `);
    const popover = fixture.querySelector<TypeLegacyPopoverControllerTestElement>(
      'type-legacy-popover-controller-test-element'
    );
    await elementIsStable(popover);
    popover.remove();
    await waitForAnimationFrames(2);
    expect(observe.mock.calls.filter(([target]) => target === popover)).toHaveLength(0);

    fixture.append(popover);
    await elementIsStable(popover);
    await waitForAnimationFrames(2);
    expect(observe.mock.calls.filter(([target]) => target === popover)).toHaveLength(1);

    popover.hidden = false;
    await expect.poll(() => popover.matches(':popover-open')).toBe(true);
  });
});
