// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { createFixture, emulateClick, removeFixture, untilEvent } from '@internals/testing';
import { ButtonFormControlMixin } from '../../mixins/button.js';
import { popoverInterest, type PopoverInterestTarget } from './popover-interest.js';

type InterestTestEvent = Event & { source: HTMLElement };

class PopoverInvokerTestButton extends ButtonFormControlMixin(HTMLElement) {}

customElements.define('popover-invoker-test-button', PopoverInvokerTestButton);

class TestPopover extends HTMLElement {
  anchor = { label: 'anchor' };
}

customElements.define('forms-test-popover', TestPopover);

function setManagedPopover(target: PopoverInterestTarget, handleAction: () => boolean) {
  target[popoverInterest] = { link: vi.fn(), unlink: vi.fn(), enter: vi.fn(), leave: vi.fn(), handleAction };
}

describe('popover invoker', () => {
  let fixture: HTMLElement;

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  describe('interest', () => {
    it('should delegate mouse hover and unlink on disconnect for a managed popover', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="target" popover></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const invokers = new Set<HTMLElement>();
      const preview = {
        link: (source: HTMLElement) => invokers.add(source),
        unlink: (source: HTMLElement) => invokers.delete(source),
        enter: () => target.showPopover(),
        leave: () => target.hidePopover(),
        handleAction: () => false
      };
      Object.assign(target, { [popoverInterest]: preview });
      element.interestForElement = target;

      element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
      expect(target.matches(':popover-open')).toBe(false);
      element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      expect(invokers.has(element)).toBe(true);
      expect(target.matches(':popover-open')).toBe(true);

      element.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      expect(target.matches(':popover-open')).toBe(false);
      element.remove();
      expect(invokers.has(element)).toBe(false);
    });

    it('should dispatch interest and loseinterest events from pointer hover', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target"></popover-invoker-test-button>
        <div id="target"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const interest = untilEvent<InterestTestEvent>(target, 'interest');
      const loseinterest = untilEvent<InterestTestEvent>(target, 'loseinterest');

      element.dispatchEvent(new MouseEvent('mouseenter'));
      element.dispatchEvent(new MouseEvent('mouseleave'));

      expect((await interest).source).toBe(element);
      expect((await loseinterest).source).toBe(element);
    });

    it('should dispatch interest and loseinterest events from focus-visible focus and blur', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target"></popover-invoker-test-button>
        <div id="target"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const interest = untilEvent<InterestTestEvent>(target, 'interest');
      const loseinterest = untilEvent<InterestTestEvent>(target, 'loseinterest');
      const focusVisibleMatch = vi.spyOn(element, 'matches').mockReturnValue(true);

      element.dispatchEvent(new FocusEvent('focus'));
      element.dispatchEvent(new FocusEvent('blur'));

      expect((await interest).source).toBe(element);
      expect((await loseinterest).source).toBe(element);
      expect(focusVisibleMatch).toHaveBeenCalledWith(':focus-visible');
    });

    it('should not dispatch interest from focus that is not focus-visible', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target"></popover-invoker-test-button>
        <div id="target"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const interest = vi.fn();
      target.addEventListener('interest', interest);
      const focusVisibleMatch = vi.spyOn(element, 'matches').mockReturnValue(false);

      element.dispatchEvent(new FocusEvent('focus'));

      expect(interest).not.toHaveBeenCalled();
      expect(focusVisibleMatch).toHaveBeenCalledWith(':focus-visible');
    });

    it('should not dispatch interest while its popover target is open', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="tooltip"></popover-invoker-test-button>
        <div id="tooltip"></div>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const tooltip = fixture.querySelector<HTMLElement>('#tooltip')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const interest = vi.fn();
      tooltip.addEventListener('interest', interest);
      element.popoverTargetElement = popover;
      popover.showPopover();

      element.dispatchEvent(new MouseEvent('mouseenter'));

      expect(interest).not.toHaveBeenCalled();
    });

    it('should support direct interestForElement references', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="target"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const interest = untilEvent<InterestTestEvent>(target, 'interest');

      element.interestForElement = target;
      element.dispatchEvent(new MouseEvent('mouseenter'));

      expect((await interest).source).toBe(element);
    });

    it('should infer interest target from hint popover target', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button popovertarget="hint"></popover-invoker-test-button>
        <div id="hint" popover="hint"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#hint')!;
      const interest = untilEvent<InterestTestEvent>(target, 'interest');

      element.dispatchEvent(new MouseEvent('mouseenter'));

      expect((await interest).source).toBe(element);
      expect(element.interestForElement).toBe(target);
    });

    it('should re-resolve inferred targets when popovertarget changes', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button
          popovertarget="first"
          style="interest-delay-start: 0s"></popover-invoker-test-button>
        <div id="first" popover="hint"></div>
        <div id="second" popover="hint"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const second = fixture.querySelector<HTMLElement>('#second')!;
      element.dispatchEvent(new MouseEvent('mouseenter'));
      expect(first.matches(':popover-open')).toBe(true);
      element.setAttribute('popovertarget', 'second');
      element.dispatchEvent(new MouseEvent('mouseenter'));
      expect(first.matches(':popover-open')).toBe(false);
      expect(second.matches(':popover-open')).toBe(true);

      expect(element.interestForElement).toBe(second);
    });

    it('should preserve the preview started by a previous target’s loseinterest listener', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="first" style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="first" popover="manual"></div>
        <div id="second" popover="manual"></div>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const second = fixture.querySelector<HTMLElement>('#second')!;
      const lost = vi.fn();
      second.addEventListener('loseinterest', lost);
      first.addEventListener('loseinterest', () => invoker.dispatchEvent(new MouseEvent('mouseenter')), { once: true });

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.setAttribute('interestfor', 'second');
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      expect(first.matches(':popover-open')).toBe(false);
      expect(second.matches(':popover-open')).toBe(true);

      invoker.dispatchEvent(new MouseEvent('mouseleave'));
      await expect.poll(() => lost.mock.calls.length).toBe(1);
      expect(second.matches(':popover-open')).toBe(false);
    });

    it('should report loss of interest without hiding a popover opened by its interest listener', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target" style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="target" popover></div>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const show = vi.spyOn(target, 'showPopover');
      const lost = vi.fn();
      target.addEventListener('interest', () => target.showPopover(), { once: true });
      target.addEventListener('loseinterest', lost);

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      expect(target.matches(':popover-open')).toBe(true);
      invoker.dispatchEvent(new MouseEvent('mouseleave'));

      await expect.poll(() => lost.mock.calls.length).toBe(1);
      expect(show).toHaveBeenCalledOnce();
      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should preserve a replacement preview opened during loseinterest', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target" style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="target" popover="manual"></div>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const reopened = vi.fn(() => {
        target.hidePopover();
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
      });
      target.addEventListener('loseinterest', reopened, { once: true });

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new MouseEvent('mouseleave'));

      await expect.poll(() => reopened.mock.calls.length).toBe(1);
      expect(target.matches(':popover-open')).toBe(true);
      invoker.dispatchEvent(new MouseEvent('mouseleave'));
      await expect.poll(() => target.matches(':popover-open')).toBe(false);
    });

    it('should preserve a preview reopened by another invoker during loseinterest', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button
          id="first"
          interestfor="target"
          style="interest-delay: 0s"></popover-invoker-test-button>
        <popover-invoker-test-button
          id="second"
          interestfor="target"
          style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="target" popover="manual"></div>
      `);
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const second = fixture.querySelector<HTMLElement>('#second')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const reopened = vi.fn(() => {
        target.hidePopover();
        second.dispatchEvent(new MouseEvent('mouseenter'));
      });
      target.addEventListener('loseinterest', reopened, { once: true });

      first.dispatchEvent(new MouseEvent('mouseenter'));
      first.dispatchEvent(new MouseEvent('mouseleave'));

      await expect.poll(() => reopened.mock.calls.length).toBe(1);
      expect(target.matches(':popover-open')).toBe(true);
      second.dispatchEvent(new MouseEvent('mouseleave'));
      await expect.poll(() => target.matches(':popover-open')).toBe(false);
    });

    it('should close an opening that was replaced during beforetoggle', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="first" style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="first" popover="manual"></div>
        <div id="second" popover="manual"></div>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const second = fixture.querySelector<HTMLElement>('#second')!;
      first.addEventListener(
        'beforetoggle',
        () => {
          invoker.style.setProperty('interest-delay-start', '0.01s');
          invoker.interestForElement = second;
          invoker.dispatchEvent(new MouseEvent('mouseenter'));
        },
        { once: true }
      );

      invoker.dispatchEvent(new MouseEvent('mouseenter'));

      expect(first.matches(':popover-open')).toBe(false);
      await expect.poll(() => second.matches(':popover-open')).toBe(true);
    });

    it('should close the preview when autofocus moves into it and then leaves', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button tabindex="0" interestfor="target" style="interest-delay: 0s"
          >Preview</popover-invoker-test-button
        >
        <div id="target" popover="manual"><button>Inside</button></div>
        <button id="outside">Outside</button>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#target')!;
      const outside = fixture.querySelector<HTMLButtonElement>('#outside')!;
      const inside = target.querySelector('button')!;
      inside.autofocus = true;

      invoker.focus();
      expect(document.activeElement).toBe(inside);
      expect(target.matches(':popover-open')).toBe(true);
      outside.focus();

      await expect.poll(() => target.matches(':popover-open')).toBe(false);
    });

    describe('delayed opening', () => {
      let invoker: PopoverInvokerTestButton;
      let target: HTMLElement;
      let activation: HTMLElement;

      beforeEach(async () => {
        fixture = await createFixture(html`
          <popover-invoker-test-button
            interestfor="target"
            popovertarget="activation"
            style="interest-delay: 0.5s"></popover-invoker-test-button>
          <div id="target" popover="manual"></div>
          <div id="activation" popover="manual"></div>
        `);
        invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
        target = fixture.querySelector<HTMLElement>('#target')!;
        activation = fixture.querySelector<HTMLElement>('#activation')!;
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      });

      afterEach(() => vi.useRealTimers());

      it('should skip interest if the activation popover opens while waiting', () => {
        const interest = vi.fn();
        target.addEventListener('interest', interest);
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        activation.showPopover();
        vi.advanceTimersByTime(500);

        expect(interest).not.toHaveBeenCalled();
        expect(target.matches(':popover-open')).toBe(false);
      });

      it('should cancel a waiting preview when focus leaves and the pointer is away', () => {
        const interest = vi.fn();
        target.addEventListener('interest', interest);
        invoker.tabIndex = 0;
        invoker.focus();
        expect(invoker.matches(':focus-visible')).toBe(true);
        invoker.blur();
        vi.advanceTimersByTime(500);

        expect(interest).not.toHaveBeenCalled();
      });

      it('should skip the preview if the interest listener opens the activation popover', () => {
        target.addEventListener('interest', () => activation.showPopover(), { once: true });
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        vi.advanceTimersByTime(500);

        expect(activation.matches(':popover-open')).toBe(true);
        expect(target.matches(':popover-open')).toBe(false);

        activation.hidePopover();
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        vi.advanceTimersByTime(500);
        expect(target.matches(':popover-open')).toBe(true);
      });

      it('should allow another attempt after opening throws', () => {
        const failure = new DOMException('Could not open the preview', 'InvalidStateError');
        vi.spyOn(target, 'showPopover').mockImplementationOnce(() => {
          throw failure;
        });
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        expect(() => vi.advanceTimersByTime(500)).toThrow(failure);

        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        vi.advanceTimersByTime(500);
        expect(target.matches(':popover-open')).toBe(true);
      });

      it('should retain a replacement preview when an earlier opening throws', () => {
        const failure = new DOMException('Could not open the preview', 'InvalidStateError');
        vi.spyOn(target, 'showPopover').mockImplementationOnce(() => {
          invoker.removeAttribute('popovertarget');
          invoker.setAttribute('interestfor', 'activation');
          invoker.dispatchEvent(new MouseEvent('mouseenter'));
          throw failure;
        });
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        expect(() => vi.advanceTimersByTime(500)).toThrow(failure);

        vi.advanceTimersByTime(500);
        expect(activation.matches(':popover-open')).toBe(true);
      });
    });

    describe('disconnect during opening', () => {
      let invoker: PopoverInvokerTestButton;
      let target: HTMLElement;

      beforeEach(async () => {
        fixture = await createFixture(html`
          <popover-invoker-test-button interestfor="target" style="interest-delay: 0s"></popover-invoker-test-button>
          <div id="target" popover="manual"></div>
        `);
        invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
        target = fixture.querySelector<HTMLElement>('#target')!;
        target.addEventListener('beforetoggle', () => invoker.remove(), { once: true });
      });

      it('should roll back a popover opened by the invoker', async () => {
        const lost = vi.fn();
        target.addEventListener('loseinterest', lost);

        invoker.dispatchEvent(new MouseEvent('mouseenter'));

        expect(invoker.isConnected).toBe(false);
        expect(target.matches(':popover-open')).toBe(false);
        expect(lost).not.toHaveBeenCalled();

        fixture.append(invoker);
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        expect(target.matches(':popover-open')).toBe(true);
        invoker.dispatchEvent(new MouseEvent('mouseleave'));
        await expect.poll(() => lost.mock.calls.length).toBe(1);
        expect(target.matches(':popover-open')).toBe(false);
      });

      it('should preserve a popover opened by an interest listener', () => {
        target.addEventListener('interest', () => target.showPopover(), { once: true });

        invoker.dispatchEvent(new MouseEvent('mouseenter'));

        expect(invoker.isConnected).toBe(false);
        expect(target.matches(':popover-open')).toBe(true);
      });
    });

    it('should preserve explicitly assigned interest targets when popovertarget changes', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button popovertarget="first"></popover-invoker-test-button>
        <div id="first" popover="hint"></div>
        <div id="second" popover="hint"></div>
        <div id="explicit"></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const explicit = fixture.querySelector<HTMLElement>('#explicit')!;

      element.dispatchEvent(new MouseEvent('mouseenter'));
      expect(element.interestForElement).toBe(first);

      const explicitInterest = untilEvent<InterestTestEvent>(explicit, 'interest');
      element.interestForElement = explicit;
      element.setAttribute('popovertarget', 'second');
      element.dispatchEvent(new MouseEvent('mouseenter'));

      expect((await explicitInterest).source).toBe(element);
      expect(element.interestForElement).toBe(explicit);
    });

    it('should no-op for missing targets and after disconnect', async () => {
      fixture = await createFixture(
        html`<popover-invoker-test-button interestfor="missing"></popover-invoker-test-button>`
      );
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;

      element.dispatchEvent(new MouseEvent('mouseenter'));
      expect(element.interestForElement).toBe(null);

      const target = document.createElement('div');
      let fired = false;
      target.addEventListener('interest', () => (fired = true));
      element.interestForElement = target;
      element.remove();
      element.dispatchEvent(new MouseEvent('mouseenter'));

      expect(fired).toBe(false);
    });
  });

  describe('commands during interest previews', () => {
    let invoker: PopoverInvokerTestButton;
    let nativeInvoker: HTMLButtonElement;
    let popover: HTMLElement;

    beforeEach(async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button
          interestfor="preview"
          commandfor="preview"
          command="show-popover"
          style="interest-delay: 0s"
          >Preview</popover-invoker-test-button
        >
        <button commandfor="preview">Activate</button>
        <div id="preview" popover>Contents</div>
      `);
      invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      nativeInvoker = fixture.querySelector('button')!;
      popover = fixture.querySelector<HTMLElement>('#preview')!;
    });

    async function leavePreviewAfterShowCommand() {
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      expect(popover.matches(':popover-open')).toBe(true);
      await emulateClick(invoker);

      const lost = vi.fn();
      popover.addEventListener('loseinterest', lost);
      invoker.dispatchEvent(new MouseEvent('mouseleave'));
      await expect.poll(() => lost.mock.calls.length).toBe(1);
    }

    async function commandDuringPendingInterest(command: 'hide-popover' | 'toggle-popover') {
      invoker.style.setProperty('interest-delay-start', '0.5s');
      nativeInvoker.command = command;
      const interest = vi.fn();
      const received = vi.fn();
      popover.addEventListener('interest', interest);
      popover.addEventListener('command', received);

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        invoker.dispatchEvent(new MouseEvent('mouseenter'));
        expect(popover.matches(':popover-open')).toBe(false);
        nativeInvoker.click();
        expect(received).toHaveBeenCalledOnce();
        await Promise.resolve();
        vi.advanceTimersByTime(500);

        expect(interest).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    }

    it('should keep a preview open after a show command and loss of interest', async () => {
      await leavePreviewAfterShowCommand();
      expect(popover.matches(':popover-open')).toBe(true);
    });

    it('should close a preview when the show command is canceled and interest ends', async () => {
      popover.addEventListener('command', event => event.preventDefault(), { once: true });
      await leavePreviewAfterShowCommand();
      expect(popover.matches(':popover-open')).toBe(false);
    });

    it('should close a preview after a canceled native show command and pointer exit', async () => {
      nativeInvoker.command = 'show-popover';
      popover.popover = 'manual';
      invoker.style.display = 'inline-block';
      invoker.style.setProperty('interest-delay-end', '0.5s');
      const outside = document.createElement('button');
      outside.textContent = 'Outside';
      nativeInvoker.after(outside);
      const cancel = vi.fn((event: Event) => {
        expect(popover.matches(':popover-open')).toBe(true);
        event.preventDefault();
      });
      popover.addEventListener('command', cancel);

      await userEvent.hover(invoker);
      expect(popover.matches(':popover-open')).toBe(true);
      await userEvent.click(nativeInvoker);
      expect(cancel).toHaveBeenCalledOnce();
      await userEvent.hover(outside);

      await expect.poll(() => popover.matches(':popover-open'), { timeout: 2000 }).toBe(false);
    });

    it('should close the preview after a descendant receives a show command', async () => {
      const child = document.createElement('div');
      child.id = 'child';
      child.popover = 'manual';
      popover.append(child);
      nativeInvoker.setAttribute('commandfor', child.id);
      nativeInvoker.command = 'show-popover';

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      nativeInvoker.click();
      expect(child.matches(':popover-open')).toBe(true);
      invoker.dispatchEvent(new MouseEvent('mouseleave'));

      await expect.poll(() => popover.matches(':popover-open')).toBe(false);
    });

    it('should stay closed when a hide command cancels pending interest', async () => {
      await commandDuringPendingInterest('hide-popover');
      expect(popover.matches(':popover-open')).toBe(false);
    });

    it('should close a pending preview whose timer runs before hide command cleanup', () => {
      invoker.style.setProperty('interest-delay-start', '0.5s');
      nativeInvoker.command = 'hide-popover';
      const received = vi.fn();
      popover.addEventListener('command', received);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        // Both timers are due together. The click queues command cleanup behind the preview timer.
        setTimeout(() => nativeInvoker.click(), 500);
        invoker.dispatchEvent(new MouseEvent('mouseenter'));

        vi.advanceTimersByTime(501);

        expect(received).toHaveBeenCalledOnce();
        expect(popover.matches(':popover-open')).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should keep tracking an open preview when a hide command has no closing action', async () => {
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      const lost = vi.fn();
      popover.addEventListener('loseinterest', lost);
      popover.dispatchEvent(new CommandEvent('command', { command: 'hide-popover' }));
      await new Promise(resolve => setTimeout(resolve));
      expect(popover.matches(':popover-open')).toBe(true);

      invoker.dispatchEvent(new MouseEvent('mouseleave'));

      await expect.poll(() => lost.mock.calls.length).toBe(1);
      expect(popover.matches(':popover-open')).toBe(false);
    });

    it('should open normally when a toggle command cancels pending interest', async () => {
      await commandDuringPendingInterest('toggle-popover');
      expect(popover.matches(':popover-open')).toBe(true);
    });

    it('should skip an interest preview when an interest listener removes the target', () => {
      popover.addEventListener('interest', () => popover.remove());

      invoker.dispatchEvent(new MouseEvent('mouseenter'));

      expect(popover.isConnected).toBe(false);
      expect(popover.matches(':popover-open')).toBe(false);
    });
  });

  describe('preview lifecycle', () => {
    let invoker: PopoverInvokerTestButton;
    let target: HTMLElement;

    beforeEach(async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="target" style="interest-delay: 0s"></popover-invoker-test-button>
        <div id="target" popover="auto"></div>
      `);
      invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      target = fixture.querySelector<HTMLElement>('#target')!;
    });

    afterEach(() => vi.useRealTimers());

    it('should not dispatch interest again while the preview is already active', () => {
      const interest = vi.fn();
      target.addEventListener('interest', interest);

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new MouseEvent('mouseenter'));

      expect(interest).toHaveBeenCalledOnce();
      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should keep a pending preview on repeated interest', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      invoker.style.setProperty('interest-delay-start', '0.5s');
      const interest = vi.fn();
      target.addEventListener('interest', interest);

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(500);

      expect(interest).toHaveBeenCalledOnce();
      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should cancel a pending preview when the invoker hides its target', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      invoker.style.setProperty('interest-delay-start', '0.5s');
      invoker.setAttribute('popovertarget', 'target');
      invoker.popoverTargetAction = 'hide';

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.click();
      vi.advanceTimersByTime(500);

      expect(target.matches(':popover-open')).toBe(false);
    });

    it('should not reopen a preview dismissed by pointer activation when toggled', () => {
      invoker.setAttribute('popovertarget', 'target');
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new PointerEvent('pointerup'));
      target.hidePopover();

      invoker.click();

      expect(target.matches(':popover-open')).toBe(false);
    });

    it('should report loss of interest after a pointer-dismissed preview', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const lost = vi.fn();
      target.addEventListener('loseinterest', lost);

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new PointerEvent('pointerup'));
      target.hidePopover();
      vi.runOnlyPendingTimers();

      expect(lost).toHaveBeenCalledOnce();
    });

    it('should not reopen a preview dismissed by pointer activation for a toggle command', () => {
      invoker.setAttribute('commandfor', 'target');
      invoker.setAttribute('command', 'toggle-popover');
      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new PointerEvent('pointerup'));
      target.hidePopover();

      invoker.click();

      expect(target.matches(':popover-open')).toBe(false);
    });

    it('should keep a preview open when the pointer returns before its close delay', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      invoker.style.setProperty('interest-delay-end', '0.5s');

      invoker.dispatchEvent(new MouseEvent('mouseenter'));
      invoker.dispatchEvent(new MouseEvent('mouseleave'));
      target.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(500);

      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should keep a pending preview while the invoker keeps focus', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      invoker.style.setProperty('interest-delay-start', '0.5s');
      invoker.tabIndex = 0;

      // Keyboard input keeps programmatic focus focus-visible after earlier pointer tests.
      await userEvent.keyboard('{Shift}');
      invoker.focus();
      invoker.dispatchEvent(new FocusEvent('blur'));
      vi.advanceTimersByTime(500);

      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should not close a preview while the invoker keeps focus', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      invoker.style.setProperty('interest-delay-end', '0.5s');
      invoker.tabIndex = 0;

      await userEvent.keyboard('{Shift}');
      invoker.focus();
      expect(invoker.matches(':focus-visible')).toBe(true);
      expect(target.matches(':popover-open')).toBe(true);
      invoker.dispatchEvent(new MouseEvent('mouseleave'));
      vi.advanceTimersByTime(500);

      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should move focus into an open preview on tab when the invoker has a shadow root', () => {
      invoker.attachShadow({ mode: 'open' });
      target.innerHTML =
        '<span tabindex="-1">Skip</span><span tabindex="0" hidden>Hidden</span><button>Inside</button>';
      invoker.dispatchEvent(new MouseEvent('mouseenter'));

      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      invoker.dispatchEvent(tab);

      expect(tab.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(target.querySelector('button'));
    });
  });

  describe('activation', () => {
    it('should let a managed popover consume activation before toggling', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#popover')!;
      const handleAction = vi.fn(() => true);
      setManagedPopover(target, handleAction);
      element.popoverTargetElement = target;
      element.interestForElement = target;
      target.showPopover();
      await emulateClick(element);

      expect(handleAction).toHaveBeenCalledExactlyOnceWith('toggle', element);
      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should keep the first activation open when the target handles interest', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover></div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const target = fixture.querySelector<HTMLElement>('#popover')!;
      setManagedPopover(target, () => false);
      target.addEventListener('loseinterest', () => target.hidePopover());
      element.popoverTargetElement = target;
      element.interestForElement = target;

      await emulateClick(element);
      expect(target.matches(':popover-open')).toBe(true);
    });

    it('should resolve popover targets by id and toggle them', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover').mockImplementation(() => false);

      element.setAttribute('popovertarget', 'popover');
      await emulateClick(element);

      expect(element.popoverTargetElement).toBe(popover);
      expect(element.getAttribute('popovertarget')).toBe('popover');
      expect(togglePopover).toHaveBeenCalledWith({ source: element });
    });

    it('should clear the popover target when the popovertarget attribute is removed', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover').mockImplementation(() => false);

      element.setAttribute('popovertarget', 'popover');
      await emulateClick(element);
      expect(element.popoverTargetElement).toBe(popover);

      togglePopover.mockClear();
      element.removeAttribute('popovertarget');
      await emulateClick(element);

      expect(element.popoverTargetElement).toBeNull();
      expect(togglePopover).not.toHaveBeenCalled();
    });

    it('should not invoke a popover from a canceled click', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover').mockImplementation(() => false);
      fixture.addEventListener('click', event => event.preventDefault(), { capture: true });
      element.popoverTargetElement = popover;

      element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      expect(togglePopover).not.toHaveBeenCalled();
    });

    it('should follow a changed popover target id', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="tooltip"></div>
        <div id="first" popover>first</div>
        <div id="second" popover>second</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const tooltip = fixture.querySelector<HTMLElement>('#tooltip')!;
      const first = fixture.querySelector<HTMLElement>('#first')!;
      const second = fixture.querySelector<HTMLElement>('#second')!;
      const loseInterest = vi.fn();
      tooltip.addEventListener('loseinterest', loseInterest);

      element.interestForElement = tooltip;
      element.popoverTargetAction = 'show';
      element.setAttribute('popovertarget', 'first');
      await emulateClick(element);
      first.hidePopover();

      loseInterest.mockClear();
      element.setAttribute('popovertarget', 'second');
      await emulateClick(element);

      expect(element.popoverTargetElement).toBe(second);
      expect(first.matches(':popover-open')).toBe(false);
      expect(second.matches(':popover-open')).toBe(true);
      expect(loseInterest).toHaveBeenCalledOnce();
    });

    it('should preserve tooltip interest when opening is canceled', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="tooltip"></div>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const tooltip = fixture.querySelector<HTMLElement>('#tooltip')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const loseInterest = vi.fn();
      tooltip.addEventListener('loseinterest', loseInterest);
      popover.addEventListener('beforetoggle', event => event.preventDefault());
      element.interestForElement = tooltip;
      element.popoverTargetElement = popover;

      await emulateClick(element);

      expect(popover.matches(':popover-open')).toBe(false);
      expect(loseInterest).not.toHaveBeenCalled();
    });

    it('should preserve tooltip interest when toggling a popover closed', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="tooltip"></div>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const tooltip = fixture.querySelector<HTMLElement>('#tooltip')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const loseInterest = vi.fn();
      tooltip.addEventListener('loseinterest', loseInterest);
      element.interestForElement = tooltip;
      element.popoverTargetElement = popover;
      popover.showPopover();

      await emulateClick(element);

      expect(popover.matches(':popover-open')).toBe(false);
      expect(loseInterest).not.toHaveBeenCalled();
    });

    it('should support direct popover target properties and show or hide actions', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const showPopover = vi.spyOn(popover, 'showPopover').mockImplementation(() => undefined);
      const hidePopover = vi.spyOn(popover, 'hidePopover').mockImplementation(() => undefined);

      element.popoverTargetElement = popover;
      element.popoverTargetAction = 'show';
      await emulateClick(element);

      element.popoverTargetAction = 'hide';
      await emulateClick(element);

      expect(showPopover).toHaveBeenCalledWith({ source: element });
      expect(hidePopover).toHaveBeenCalledTimes(1);
    });

    it('should no-op when disabled or missing a target', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover').mockImplementation(() => false);

      await emulateClick(element);

      element.popoverTargetElement = popover;
      element.disabled = true;
      await emulateClick(element);

      expect(togglePopover).not.toHaveBeenCalled();
    });

    it('should pass the anchor as the popover source when the target has an anchor', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="anchor"></div>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const anchor = fixture.querySelector<HTMLElement>('#anchor')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const showPopover = vi.spyOn(popover, 'showPopover').mockImplementation(() => undefined);

      Object.defineProperty(popover, 'anchor', { configurable: true, value: 'anchor' });
      element.popoverTargetElement = popover;
      element.popoverTargetAction = 'show';
      await emulateClick(element);

      expect(showPopover).toHaveBeenCalledWith({ source: anchor });
    });

    it('should use the invoker as the source for a custom popover with an unrelated anchor property', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button popovertarget="popover"></popover-invoker-test-button>
        <forms-test-popover id="popover" popover></forms-test-popover>
      `);
      const invoker = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover');

      await emulateClick(invoker);

      expect(togglePopover).toHaveBeenCalledExactlyOnceWith({ source: invoker });
      expect(popover.matches(':popover-open')).toBe(true);
    });

    it('should hand over tooltip interest after an anchored target popover opens from the trigger', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="tooltip" popovertarget="popover"></popover-invoker-test-button>
        <div id="tooltip"></div>
        <div id="anchor"></div>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const tooltip = fixture.querySelector<HTMLElement>('#tooltip')!;
      const anchor = fixture.querySelector<HTMLElement>('#anchor')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      let interestSource: HTMLElement | undefined;
      let popoverSource: ToggleEvent['source'] | undefined;
      tooltip.addEventListener('loseinterest', event => {
        interestSource = (event as InterestTestEvent).source;
      });
      popover.addEventListener('beforetoggle', event => {
        popoverSource = event.source;
      });

      Object.defineProperty(popover, 'anchor', { configurable: true, value: 'anchor' });
      element.interestForElement = tooltip;
      element.setAttribute('popovertarget', 'popover');
      await emulateClick(element);

      expect(element.popoverTargetElement).toBe(popover);
      expect(popover.matches(':popover-open')).toBe(true);
      expect(popoverSource).toBe(anchor);
      expect(interestSource).toBe(element);
    });

    it('should preview and activate a plain HTML popover', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button interestfor="popover" popovertarget="popover" style="interest-delay: 0s"
          >Open</popover-invoker-test-button
        >
        <div id="popover" popover>Contents</div>
      `);
      const trigger = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('#popover')!;
      trigger.popoverTargetAction = 'show';
      trigger.dispatchEvent(new MouseEvent('mouseenter'));
      expect(popover.matches(':popover-open')).toBe(true);

      await emulateClick(trigger);
      const lost = untilEvent(popover, 'loseinterest');
      trigger.dispatchEvent(new MouseEvent('mouseleave'));
      await lost;
      expect(popover.matches(':popover-open')).toBe(true);
    });

    it('should remove click behavior on disconnect', async () => {
      fixture = await createFixture(html`
        <popover-invoker-test-button></popover-invoker-test-button>
        <div id="popover" popover>popover</div>
      `);
      const element = fixture.querySelector<PopoverInvokerTestButton>('popover-invoker-test-button')!;
      const popover = fixture.querySelector<HTMLElement>('[popover]')!;
      const togglePopover = vi.spyOn(popover, 'togglePopover').mockImplementation(() => false);

      element.popoverTargetElement = popover;
      element.remove();
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(togglePopover).not.toHaveBeenCalled();
    });
  });
});
