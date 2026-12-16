// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators/custom-element.js';
import { property } from 'lit/decorators/property.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createControllerRegistry } from '@nvidia-elements/foundations/internal/controllers';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

@customElement('dynamic-controller-test-host')
class TestHost extends LitElement {
  @property({ type: Boolean }) enabled = false;
}

describe('createControllerRegistry', () => {
  let fixture: HTMLElement;
  let host: TestHost;

  beforeEach(async () => {
    fixture = await createFixture(html`<dynamic-controller-test-host></dynamic-controller-test-host>`);
    host = fixture.querySelector<TestHost>('dynamic-controller-test-host')!;
    await elementIsStable(host);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('attaches a late registration once when the observed host enables it', async () => {
    const registry = createControllerRegistry<TestHost, 'feature'>();
    const attach = vi.fn();
    const duplicate = vi.fn();
    registry.observe(host);
    registry.observe(host);
    registry.register('feature', { isEnabled: element => element.enabled, attach });
    registry.register('feature', { isEnabled: () => true, attach: duplicate });
    await elementIsStable(host);

    expect(attach).not.toHaveBeenCalled();
    expect(duplicate).not.toHaveBeenCalled();
    host.enabled = true;
    await elementIsStable(host);
    expect(attach).toHaveBeenCalledExactlyOnceWith(host);

    host.enabled = false;
    await elementIsStable(host);
    host.enabled = true;
    await elementIsStable(host);
    expect(attach).toHaveBeenCalledTimes(1);
  });

  it('picks up a registration on reconnect without scheduling updates while detached', async () => {
    const registry = createControllerRegistry<TestHost, 'feature'>();
    const attach = vi.fn();
    registry.observe(host);
    host.remove();
    const requestUpdate = vi.spyOn(host, 'requestUpdate');
    registry.register('feature', { isEnabled: () => true, attach });
    expect(requestUpdate).not.toHaveBeenCalled();

    host.requestUpdate();
    await host.updateComplete;
    expect(attach).not.toHaveBeenCalled();

    fixture.append(host);
    await elementIsStable(host);
    expect(attach).toHaveBeenCalledTimes(1);
    host.remove();
    fixture.append(host);
    await elementIsStable(host);
    expect(attach).toHaveBeenCalledTimes(1);
  });
});
