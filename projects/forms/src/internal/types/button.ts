// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { MixinConstructorArguments } from '../types.js';

export type ButtonType = 'button' | 'submit' | 'reset';
export type CurrentState = 'page' | 'step';
export type PopoverTargetAction = 'show' | 'hide' | 'toggle';

export interface ButtonFormControlHost {
  connectedCallback?(): void;
  disconnectedCallback?(): void;
  attributeChangedCallback?(name: string, oldValue: string | null, newValue: string | null): void;
  requestUpdate?(name?: string, oldValue?: unknown): void;
  updateComplete?: Promise<unknown>;
}

export type Constructor = (new (...args: MixinConstructorArguments) => HTMLElement & ButtonFormControlHost) & {
  observedAttributes?: string[];
};

export type ButtonFormControlConstructor<TBase extends Constructor> = new (
  ...args: ConstructorParameters<TBase>
) => InstanceType<TBase> & ButtonFormControlMixinInstance;

export interface ButtonFormControlMixinInstance {
  /**
   * Use for toggle button types.
   * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-pressed
   * @attr pressed
   * @reflect
   */
  pressed: boolean;

  /**
   * Use for buttons that expand or collapse content.
   * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-expanded
   * @attr expanded
   * @reflect
   */
  expanded: boolean;

  /**
   * Indicates whether the element is a noninteractive visual treatment instead of a button.
   * https://developer.mozilla.org/en-US/docs/Web/HTML/Attributes/readonly
   * @attr readonly
   * @reflect
   */
  readOnly: boolean;

  /** @deprecated Use readOnly instead. */
  readonly: boolean;

  /**
   * Associates the button with a form. Set the property to a form element or its ID. The HTML attribute accepts only
   * the form ID. Reading the property returns the associated form element or `null`.
   * https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals/form
   * @attr form
   */
  form: HTMLFormElement | null | string;

  /**
   * The name of the button, submitted as a pair with the button value as part of the form data.
   * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/button#attr-name
   * @attr name
   * @reflect
   */
  name: string;

  /**
   * Defines the value associated with the button name when submitting form data.
   * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/button#attr-value
   * @attr value
   * @reflect
   */
  value: string;

  /**
   * Defines the button behavior when associated within a form element.
   * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/button#attr-type
   * @attr type
   * @reflect
   */
  type: ButtonType;

  /**
   * Prevents the user from interacting with the button. Reading returns the effective disabled state, including
   * command unavailability with commandUnavailable="disabled". Setting controls the authored disabled
   * attribute; command availability never changes that attribute.
   * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/button#attr-disabled
   * @attr disabled
   * @reflect
   */
  disabled: boolean;

  /**
   * Experimental policy for the command target's optional isCommandAvailable(command, context) query and
   * command-availability-change event. Use "disabled" to derive effective disabled state, or "hidden" to hide
   * unavailable commands without disabling them. Absent, empty, or invalid values turn the policy off.
   * The invoker supplies the context. Receivers without the query preserve normal command behavior.
   * Resolves commandfor on connection, updates, parsing completion, and explicit refresh; does not observe target
   * insertion or replacement. Explicit commandForElement references also work. The policy never changes authored
   * disabled or hidden attributes. The hidden property keeps its authored state. Setting disabled controls only
   * authored disablement; reading includes the
   * "disabled" policy. Hidden presentation uses the command-hidden custom state.
   * @attr command-unavailable
   * @reflect
   * @stable false
   */
  get commandUnavailable(): 'disabled' | 'hidden' | undefined;
  set commandUnavailable(value: 'disabled' | 'hidden' | null | undefined);

  /**
   * Resolves the command target and queries availability immediately. Call after changing imperative command
   * inputs, such as placement, or inserting or replacing a commandfor target after initial rendering.
   */
  refreshCommandAvailability(): void;

  /**
   * Sets selected state when the button belongs to a multi-choice selection group.
   * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-selected
   * @attr selected
   * @reflect
   */
  selected: boolean;

  /**
   * Sets the current state used to represent the current page or navigation link.
   * https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-current
   * @attr current
   * @reflect
   */
  get current(): CurrentState;
  set current(value: CurrentState | null | undefined);

  /**
   * Establishes a relationship between a popover and its invoker button.
   * https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/popoverTargetElement
   * @attr popovertarget
   * @reflect
   */
  popoverTargetElement: HTMLElement | null;

  /**
   * The popover target action to perform on the popover target element.
   * https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/popoverTargetAction
   * @attr popovertargetaction
   * @reflect
   */
  popoverTargetAction: PopoverTargetAction;

  /**
   * The element that receives the command.
   * https://developer.mozilla.org/en-US/docs/Web/API/Invoker_Commands_API
   * @attr commandfor
   * @reflect
   */
  commandForElement: HTMLElement | null;

  /**
   * The command to execute on the element.
   * https://developer.mozilla.org/en-US/docs/Web/API/Invoker_Commands_API
   * @attr command
   * @reflect
   */
  command: string;

  /**
   * The element that receives the interest.
   * https://developer.mozilla.org/en-US/docs/Web/API/HTMLAnchorElement/interestForElement
   * @attr interestfor
   * @reflect
   */
  interestForElement: HTMLElement | null;

  _internals: ElementInternals;
}
