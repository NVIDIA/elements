// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFixture, removeFixture } from '@internals/testing';
import { AssociationController } from './association.controller.js';

function controllerHost(host: HTMLElement) {
  return Object.assign(host, {
    addController() {},
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true)
  });
}

describe('association observation', () => {
  let fixture: HTMLElement;
  let association: AssociationController<HTMLElement> | undefined;

  afterEach(() => {
    association?.hostDisconnected();
    association = undefined;
    vi.restoreAllMocks();
    if (fixture) removeFixture(fixture);
  });

  it('restores a direct cross-shadow target reinserted into its known root', async () => {
    fixture = await createFixture(html`<div id="host"></div><div id="remote"></div>`);
    const host = fixture.querySelector<HTMLElement>('#host')!;
    const shadow = fixture.querySelector('#remote')!.attachShadow({ mode: 'open' });
    const target = document.createElement('div');
    shadow.append(target);
    let connected: HTMLElement | undefined;
    association = new AssociationController(controllerHost(host), {
      id: () => 'missing',
      element: () => target,
      accepts: (element): element is HTMLElement => element === target,
      changed: element => {
        connected = element;
      }
    });
    association.hostConnected();
    expect(connected).toBe(target);
    target.remove();
    await expect.poll(() => connected).toBeUndefined();
    shadow.append(target);
    await expect.poll(() => connected).toBe(target);
    expect(association.target).toBe(target);
  });

  it('moves observation with the same explicit target and stops observing an obsolete association', async () => {
    fixture = await createFixture(html`<div id="host"></div><div id="first"></div><div id="second"></div>`);
    const host = fixture.querySelector<HTMLElement>('#host')!;
    const first = fixture.querySelector('#first')!.attachShadow({ mode: 'open' });
    const second = fixture.querySelector('#second')!.attachShadow({ mode: 'open' });
    const target = document.createElement('div');
    const replacement = document.createElement('div');
    let explicit = target;
    first.append(target);
    first.append(replacement);
    let connected: HTMLElement | undefined;
    association = new AssociationController(controllerHost(host), {
      id: () => '',
      element: () => explicit,
      accepts: (element): element is HTMLElement => element === explicit,
      changed: element => {
        connected = element;
      }
    });
    association.hostConnected();
    second.append(target);
    // Reconcile placement even when the selected element itself has not changed.
    association.hostUpdate();
    target.remove();
    await expect.poll(() => connected).toBeUndefined();
    second.append(target);
    await expect.poll(() => connected).toBe(target);
    explicit = replacement;
    association.hostUpdate();
    expect(connected).toBe(replacement);
    target.remove();
    await Promise.resolve();
    expect(connected).toBe(replacement);
    association.hostDisconnected();
    replacement.remove();
    first.append(replacement);
    await Promise.resolve();
    expect(connected).toBeUndefined();
  });

  it('keeps target reads pure and skips defined ineligible ancestor wrappers', async () => {
    const name = `test-late-ancestor-${crypto.randomUUID()}`;
    const wrapperName = `test-defined-wrapper-${crypto.randomUUID()}`;
    customElements.define(wrapperName, class extends HTMLElement {});
    fixture = await createFixture(html`<div></div>`);
    const candidate = document.createElement(name);
    const wrapper = document.createElement(wrapperName);
    const host = document.createElement('div');
    fixture.append(candidate);
    candidate.append(wrapper);
    wrapper.append(host);
    const pending = vi.spyOn(customElements, 'whenDefined');
    let connected: HTMLElement | undefined;
    association = new AssociationController(controllerHost(host), {
      id: () => '',
      element: () => null,
      implicit: true,
      accepts: (element): element is HTMLElement => 'codeController' in element,
      changed: element => {
        connected = element;
      }
    });
    expect(association.target).toBeUndefined();
    expect(association.target).toBeUndefined();
    expect(pending).not.toHaveBeenCalled();
    association.hostConnected();
    expect(pending).toHaveBeenCalledExactlyOnceWith(name);
    association.hostDisconnected();
    host.remove();
    wrapper.append(host);
    association.hostConnected();
    expect(pending).toHaveBeenCalledOnce();
    customElements.define(
      name,
      class extends HTMLElement {
        readonly codeController = true;
      }
    );
    await expect.poll(() => connected).toBe(candidate);
  });

  it('observes late upgrades in the candidate scoped registry across reconnection', async () => {
    const name = `test-scoped-controller-${crypto.randomUUID()}`;
    customElements.define(name, class extends HTMLElement {});
    const registry = new CustomElementRegistry();
    fixture = await createFixture(html`<div id="host"></div><div id="remote"></div>`);
    const host = fixture.querySelector<HTMLElement>('#host')!;
    const options: ShadowRootInit & { customElementRegistry: CustomElementRegistry } = {
      mode: 'open',
      customElementRegistry: registry
    };
    const shadow = fixture.querySelector('#remote')!.attachShadow(options);
    shadow.innerHTML = `<${name}></${name}>`;
    const target = shadow.querySelector<HTMLElement>(name)!;
    const pending = vi.spyOn(registry, 'whenDefined');
    let connected: HTMLElement | undefined;
    association = new AssociationController(controllerHost(host), {
      id: () => '',
      element: () => target,
      accepts: (element): element is HTMLElement => 'codeController' in element,
      changed: element => {
        connected = element;
      }
    });
    association.hostConnected();
    expect(connected).toBeUndefined();
    expect(pending).toHaveBeenCalledExactlyOnceWith(name);
    association.hostDisconnected();
    host.remove();
    fixture.append(host);
    association.hostConnected();
    expect(pending).toHaveBeenCalledOnce();
    registry.define(
      name,
      class extends HTMLElement {
        readonly codeController = true;
      }
    );
    await expect.poll(() => connected).toBe(target);
    expect(association.target).toBe(target);
  });

  it('ignores an obsolete pending upgrade and observes the current explicit candidate', async () => {
    const oldName = `test-obsolete-controller-${crypto.randomUUID()}`;
    const newName = `test-current-controller-${crypto.randomUUID()}`;
    fixture = await createFixture(html`<div id="host"></div>`);
    const host = fixture.querySelector<HTMLElement>('#host')!;
    const old = document.createElement(oldName);
    const current = document.createElement(newName);
    fixture.append(old, current);
    let explicit = old;
    const changed = vi.fn();
    association = new AssociationController(controllerHost(host), {
      id: () => '',
      element: () => explicit,
      accepts: (element): element is HTMLElement => 'codeController' in element,
      changed
    });
    association.hostConnected();
    explicit = current;
    association.hostUpdate();
    customElements.define(
      oldName,
      class extends HTMLElement {
        readonly codeController = true;
      }
    );
    await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
    customElements.define(
      newName,
      class extends HTMLElement {
        readonly codeController = true;
      }
    );
    await expect.poll(() => changed).toHaveBeenCalledExactlyOnceWith(current);
  });
});
