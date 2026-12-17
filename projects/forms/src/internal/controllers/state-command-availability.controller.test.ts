// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixture, elementIsStable, emulateClick, removeFixture } from '@internals/testing';

import { ButtonFormControlMixin } from '../../mixins/button.js';
import { CheckboxFormControlMixin } from '../../mixins/checkbox.js';

class AvailabilityButton extends ButtonFormControlMixin(LitElement) {
  render() {
    return html`<slot></slot>`;
  }
}
customElements.define('availability-button-test', AvailabilityButton);

class AvailabilityCheckboxButton extends CheckboxFormControlMixin(ButtonFormControlMixin(LitElement)) {
  static readonly metadata = {
    tag: 'availability-checkbox-button-test',
    valueSchema: { type: 'string' as const }
  };

  render() {
    return html`<slot></slot>`;
  }
}
customElements.define('availability-checkbox-button-test', AvailabilityCheckboxButton);

class AvailabilityReceiver extends HTMLElement {
  available = true;
  isCommandAvailable = vi.fn((_command: string, _context: HTMLElement) => this.available);

  invalidate() {
    this.dispatchEvent(new Event('command-availability-change', { bubbles: true, composed: true }));
  }
}
customElements.define('availability-receiver-test', AvailabilityReceiver);

let upgradeName = 0;

describe('button command availability', () => {
  let fixture: HTMLElement;
  let button: AvailabilityButton;
  let receiver: AvailabilityReceiver;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <availability-button-test command="--test" commandfor="availability-target">Run</availability-button-test>
      <availability-receiver-test id="availability-target"></availability-receiver-test>
    `);
    button = fixture.querySelector<AvailabilityButton>('availability-button-test')!;
    receiver = fixture.querySelector<AvailabilityReceiver>('availability-receiver-test')!;
    await elementIsStable(button);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  async function enable() {
    button.commandUnavailable = 'disabled';
    await elementIsStable(button);
  }

  it('preserves ordinary command behavior without opting in', async () => {
    receiver.available = false;
    const commands = vi.fn();
    receiver.addEventListener('command', commands);
    receiver.invalidate();
    await emulateClick(button);
    expect(commands).toHaveBeenCalledOnce();
    expect(receiver.isCommandAvailable).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
  });

  async function expectPolicyOff(policy: string) {
    receiver.available = false;
    const listener = vi.spyOn(receiver, 'addEventListener');
    button.setAttribute('command-unavailable', policy);
    await elementIsStable(button);
    expect(button.commandUnavailable).toBeUndefined();
    expect(button.disabled).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(false);
    expect(receiver.isCommandAvailable).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalledWith('command-availability-change', expect.any(Function));
  }

  it('leaves availability off for empty attribute values', async () => {
    await expectPolicyOff('');
  });

  it('leaves availability off for unknown attribute values', async () => {
    await expectPolicyOff('invalid');
  });

  it('leaves availability off for mixed-case attribute values', async () => {
    await expectPolicyOff('Disabled');
  });

  it('leaves availability off for whitespace-prefixed attribute values', async () => {
    await expectPolicyOff(' hidden');
  });

  it('leaves availability off for Boolean-like attribute values', async () => {
    await expectPolicyOff('false');
  });

  it('reflects policy properties and normalizes invalid values without a Boolean fallback', async () => {
    button.commandUnavailable = 'hidden';
    await elementIsStable(button);
    expect(button.getAttribute('command-unavailable')).toBe('hidden');
    expect(button.commandUnavailable).toBe('hidden');
    button.commandUnavailable = null;
    expect(button.hasAttribute('command-unavailable')).toBe(false);
    expect(button.commandUnavailable).toBeUndefined();
    Reflect.set(button, 'commandUnavailable', 'invalid');
    expect(button.getAttribute('command-unavailable')).toBe('invalid');
    expect(button.commandUnavailable).toBeUndefined();
    button.commandUnavailable = undefined;
    expect(button.hasAttribute('command-unavailable')).toBe(false);
  });

  it('switches policies while the command remains unavailable and clears effects on removal', async () => {
    receiver.available = false;
    const listener = vi.spyOn(receiver, 'addEventListener');
    await enable();
    expect(button.disabled).toBe(true);
    button.commandUnavailable = 'hidden';
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(button.matches(':state(disabled)')).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(true);
    expect(button.hasAttribute('hidden')).toBe(false);
    expect(button._internals.ariaHidden).toBe(null);
    button.commandUnavailable = 'disabled';
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
    expect(button.matches(':state(command-hidden)')).toBe(false);
    button.commandUnavailable = undefined;
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(false);
    expect(listener.mock.calls.filter(([event]) => event === 'command-availability-change')).toHaveLength(1);
  });

  it('preserves authored hidden and disabled state independently of the hidden policy', async () => {
    receiver.available = false;
    button.hidden = true;
    button.disabled = true;
    button.commandUnavailable = 'hidden';
    await elementIsStable(button);
    expect(button.matches(':state(command-hidden)')).toBe(true);
    button.disabled = false;
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(button.hidden).toBe(true);
    receiver.available = true;
    receiver.invalidate();
    await elementIsStable(button);
    expect(button.matches(':state(command-hidden)')).toBe(false);
    expect(button.hidden).toBe(true);
    button.hidden = false;
    receiver.available = false;
    receiver.invalidate();
    await elementIsStable(button);
    expect(button.hidden).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(true);
    button.commandUnavailable = undefined;
    await elementIsStable(button);
    expect(button.hidden).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(false);
  });

  it('clears hidden presentation when retargeting to a receiver without the query', async () => {
    receiver.available = false;
    button.commandUnavailable = 'hidden';
    await elementIsStable(button);
    expect(button.matches(':state(command-hidden)')).toBe(true);
    const target = document.createElement('div');
    fixture.append(target);
    const listener = vi.spyOn(target, 'addEventListener');
    button.commandForElement = target;
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(button.matches(':state(command-hidden)')).toBe(false);
    expect(listener).not.toHaveBeenCalledWith('command-availability-change', expect.any(Function));
  });

  it('preserves effective disabled state through checkbox and form-control mixin composition', async () => {
    const form = document.createElement('form');
    const checkbox = document.createElement('availability-checkbox-button-test') as AvailabilityCheckboxButton;
    checkbox.name = 'enabled';
    checkbox.checked = true;
    checkbox.command = '--test';
    checkbox.commandForElement = receiver;
    checkbox.commandUnavailable = 'disabled';
    form.append(checkbox);
    fixture.append(form);
    await elementIsStable(checkbox);
    expect(new FormData(form).get('enabled')).toBe('on');
    receiver.available = false;
    receiver.invalidate();
    await elementIsStable(checkbox);
    expect(checkbox.disabled).toBe(true);
    expect(checkbox.matches(':state(disabled)')).toBe(true);
    expect(new FormData(form).get('enabled')).toBe(null);
    checkbox.disabled = false;
    checkbox.toggle();
    expect(checkbox.disabled).toBe(true);
    expect(checkbox.checked).toBe(true);
    expect(checkbox._internals.ariaDisabled).toBe('true');
    checkbox.commandUnavailable = 'hidden';
    await elementIsStable(checkbox);
    expect(checkbox.disabled).toBe(false);
    expect(checkbox.matches(':state(command-hidden)')).toBe(true);
    expect(new FormData(form).get('enabled')).toBe('on');
    checkbox.commandUnavailable = 'disabled';
    await elementIsStable(checkbox);
    expect(new FormData(form).get('enabled')).toBe(null);
    receiver.available = true;
    receiver.invalidate();
    await elementIsStable(checkbox);
    expect(checkbox.disabled).toBe(false);
    expect(new FormData(form).get('enabled')).toBe('on');
  });

  it('subscribes before querying and exposes effective disabled state', async () => {
    const addListener = vi.spyOn(receiver, 'addEventListener');
    receiver.isCommandAvailable.mockImplementation(() => {
      expect(addListener).toHaveBeenCalledWith('command-availability-change', expect.any(Function));
      return false;
    });
    await enable();
    expect(receiver.isCommandAvailable).toHaveBeenCalledWith('--test', button);
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.matches(':state(disabled)')).toBe(true);
    expect(button._internals.ariaDisabled).toBe('true');
    expect(button.tabIndex).toBe(-1);
  });

  it('stays subscribed while disabled and restores focusability and activation', async () => {
    receiver.available = false;
    await enable();
    const commands = vi.fn();
    receiver.addEventListener('command', commands);
    await emulateClick(button);
    expect(commands).not.toHaveBeenCalled();
    receiver.available = true;
    receiver.invalidate();
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(button.tabIndex).toBe(0);
    await emulateClick(button);
    expect(commands).toHaveBeenCalledOnce();
  });

  it('preserves authored disablement independently of availability', async () => {
    receiver.available = false;
    await enable();
    button.disabled = true;
    receiver.available = true;
    receiver.invalidate();
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('disabled')).toBe(true);
    receiver.available = false;
    receiver.invalidate();
    button.disabled = false;
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute('disabled')).toBe(false);
    receiver.available = true;
    receiver.invalidate();
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
  });

  it('requeries command and value changes', async () => {
    receiver.isCommandAvailable.mockImplementation(
      (command, context) => command === '--next' && 'value' in context && context.value === 'ready'
    );
    await enable();
    expect(button.disabled).toBe(true);
    button.command = '--next';
    button.value = 'ready';
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
  });

  it('refreshes imperative context inputs explicitly', async () => {
    const host = Object.assign(button, { placement: { target: 'a' } });
    receiver.isCommandAvailable.mockImplementation(
      (_command, context) =>
        'placement' in context && context.placement === host.placement && host.placement.target === 'b'
    );
    await enable();
    expect(button.disabled).toBe(true);
    host.placement = { target: 'b' };
    button.refreshCommandAvailability();
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
  });

  it('rebinds explicit references and removes the old listener', async () => {
    await enable();
    const removeListener = vi.spyOn(receiver, 'removeEventListener');
    const next = document.createElement('availability-receiver-test') as AvailabilityReceiver;
    next.available = false;
    fixture.append(next);
    button.commandForElement = next;
    await elementIsStable(button);
    expect(removeListener).toHaveBeenCalledWith('command-availability-change', expect.any(Function));
    expect(button.disabled).toBe(true);
    receiver.isCommandAvailable.mockClear();
    receiver.invalidate();
    expect(receiver.isCommandAvailable).not.toHaveBeenCalled();
  });

  it('establishes no availability listener on receivers without the query', async () => {
    receiver.available = false;
    await enable();
    const target = document.createElement('div');
    fixture.append(target);
    const addListener = vi.spyOn(target, 'addEventListener');
    button.commandForElement = target;
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(addListener).not.toHaveBeenCalledWith('command-availability-change', expect.any(Function));
    const commands = vi.fn();
    target.addEventListener('command', commands);
    await emulateClick(button);
    expect(commands).toHaveBeenCalledOnce();
  });

  it('unbinds when the behavior or command is removed', async () => {
    receiver.available = false;
    await enable();
    const removeListener = vi.spyOn(receiver, 'removeEventListener');
    button.command = '';
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    expect(removeListener).toHaveBeenCalled();
    button.command = '--test';
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
    button.removeAttribute('command-unavailable');
    await elementIsStable(button);
    expect(button.commandUnavailable).toBeUndefined();
    expect(button.disabled).toBe(false);
  });

  it('disconnects and reconnects without duplicate listeners', async () => {
    await enable();
    const addListener = vi.spyOn(receiver, 'addEventListener');
    const removeListener = vi.spyOn(receiver, 'removeEventListener');
    button.remove();
    expect(removeListener).toHaveBeenCalledOnce();
    receiver.available = false;
    fixture.append(button);
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
    expect(addListener.mock.calls.filter(([event]) => event === 'command-availability-change')).toHaveLength(1);
    receiver.isCommandAvailable.mockClear();
    receiver.invalidate();
    expect(receiver.isCommandAvailable).toHaveBeenCalledOnce();
  });

  it('resolves a forward attribute reference after connection', async () => {
    const nextButton = document.createElement('availability-button-test') as AvailabilityButton;
    nextButton.setAttribute('command-unavailable', 'disabled');
    nextButton.command = '--test';
    nextButton.setAttribute('commandfor', 'forward-target');
    fixture.append(nextButton);
    const next = document.createElement('availability-receiver-test') as AvailabilityReceiver;
    next.id = 'forward-target';
    next.available = false;
    fixture.append(next);
    await elementIsStable(nextButton);
    expect(nextButton.disabled).toBe(true);
  });

  it('keeps unresolved references enabled and discovers late targets on explicit refresh', async () => {
    button.setAttribute('commandfor', 'late-target');
    await enable();
    expect(button.disabled).toBe(false);
    const next = document.createElement('availability-receiver-test') as AvailabilityReceiver;
    next.id = 'late-target';
    next.available = false;
    fixture.append(next);
    await Promise.resolve();
    expect(next.isCommandAvailable).not.toHaveBeenCalled();
    button.refreshCommandAvailability();
    await elementIsStable(button);
    expect(button.disabled).toBe(true);
  });

  it('discovers same-id replacements on explicit refresh', async () => {
    receiver.available = false;
    await enable();
    const replacement = document.createElement('availability-receiver-test') as AvailabilityReceiver;
    replacement.id = receiver.id;
    receiver.replaceWith(replacement);
    button.refreshCommandAvailability();
    await elementIsStable(button);
    expect(button.disabled).toBe(false);
    receiver.isCommandAvailable.mockClear();
    receiver.invalidate();
    expect(receiver.isCommandAvailable).not.toHaveBeenCalled();
  });

  it('checks the capability after a custom element upgrades', async () => {
    const name = `availability-upgrade-${++upgradeName}`;
    const target = document.createElement(name);
    fixture.append(target);
    const addListener = vi.spyOn(target, 'addEventListener');
    button.commandForElement = target;
    await enable();
    expect(addListener).not.toHaveBeenCalled();
    customElements.define(
      name,
      class extends HTMLElement {
        isCommandAvailable() {
          return false;
        }
      }
    );
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    expect(addListener).toHaveBeenCalledWith('command-availability-change', expect.any(Function));
  });

  it('preserves normal behavior for reserved custom element names', async () => {
    const target = document.createElement('font-face');
    fixture.append(target);
    const listener = vi.spyOn(target, 'addEventListener');
    const commands = vi.fn();
    target.addEventListener('command', commands);
    button.commandForElement = target;
    await enable();
    await Promise.resolve();
    expect(button.disabled).toBe(false);
    expect(listener).not.toHaveBeenCalledWith('command-availability-change', expect.any(Function));
    await emulateClick(button);
    expect(commands).toHaveBeenCalledOnce();
  });

  it('ignores stale upgrade callbacks after retargeting or disconnecting', async () => {
    const name = `availability-stale-${++upgradeName}`;
    const target = document.createElement(name);
    fixture.append(target);
    const addListener = vi.spyOn(target, 'addEventListener');
    button.commandForElement = target;
    await enable();
    button.commandForElement = receiver;
    await elementIsStable(button);
    button.remove();
    customElements.define(
      name,
      class extends HTMLElement {
        isCommandAvailable() {
          return false;
        }
      }
    );
    await Promise.resolve();
    expect(addListener).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
  });
});
