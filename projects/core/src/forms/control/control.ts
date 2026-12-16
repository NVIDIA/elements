// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues, TemplateResult } from 'lit';
import { LitElement, html, nothing, isServer } from 'lit';
import { property } from 'lit/decorators/property.js';

import {
  associateLabel,
  associateAriaDescribedBy,
  associateDataList,
  appendRootNodeStyle,
  getAttributeListChanges,
  hostAttr,
  typeSSR
} from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ControlLayout } from '@nvidia-elements/core/internal';

import type { ControlMessage } from '../control-message/control-message.js';
import { getControlLayout, setupControlLayoutStates } from '../utils/layout.js';
import {
  releaseInputValidation,
  setupControlValidationStates,
  setupControlStates,
  setupControlStatusStates,
  inputQuery,
  type ControlStateCleanup
} from '../utils/states.js';
import styles from './control.css?inline';
import globalStyles from './control.global.css?inline';

interface ResettableControl {
  getAttribute: Element['getAttribute'];
  value: string;
}

type ControlInput = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | ResettableControl;

/**
 * @element nve-control
 * @description Wraps a form input with its associated label and validation messages, managing layout and accessibility associations.
 * @documentation https://nvidia.github.io/elements/docs/elements/control/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/forms
 * @slot - Control input element
 * @slot label - Label element
 * @slot messages - Messages element
 * @cssprop --cursor
 * @cssprop --accent-color
 * @cssprop --color
 * @cssprop --label-color
 * @cssprop --label-width
 * @cssprop --label-font-weight
 * @cssprop --label-font-size
 * @cssprop --control-width
 * @cssprop --control-height
 * @cssprop --label-text-transform - Capitalization of the label text.
 * @cssprop --opacity - Opacity of the input area.
 * @cssprop --filter - CSS filter applied to the input area.
 * @cssprop --width - Host width used by field styles. The `fit-content` and `fit-text` attributes set this value.
 * @cssprop --max-width - Upper width limit for the control.

 * @aria https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals
 * @package true
 */
@typeSSR()
export class Control extends LitElement {
  /** Set current visual state for control. This overrides any validation states active. */
  @property({ type: String }) status: 'warning' | 'error' | 'success' | 'disabled';

  /** Sets the preferred control layout. */
  @property({ type: String }) layout: ControlLayout;

  @hostAttr({ attribute: '_effective-layout' }) protected effectiveLayout: ControlLayout;

  /** Sets the input to match the width of the active text content of the control value. Only applicable to vertical input box type controls (input, select) */
  @property({ type: Boolean, reflect: true, attribute: 'fit-text' }) fitText = false;

  /** Sets the input to match native default content block */
  @property({ type: Boolean, reflect: true, attribute: 'fit-content' }) fitContent = false;

  /** Component-specific defaults supplied by a derived control. */
  protected get i18nDefaults(): I18nDefaults {
    return {};
  }

  #i18nController: I18nController<this> = new I18nController<this>(this, this.i18nDefaults);

  /** Enables internal string values to update for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  /** Set the visual prominence of the control */
  @property({ type: String, reflect: true }) prominence: 'muted';

  get #label() {
    return this.shadowRoot
      ?.querySelector<HTMLSlotElement>('slot[name="label"]')
      ?.assignedElements({ flatten: true })?.[0] as HTMLLabelElement;
  }

  get #messages() {
    return (this.shadowRoot
      ?.querySelector<HTMLSlotElement>('slot[name="messages"]')
      ?.assignedElements({ flatten: true }) ?? []) as ControlMessage[];
  }

  #input: HTMLInputElement;

  /** @private */
  get input(): HTMLInputElement {
    if (!isServer && !this.#input) {
      this.#input = this.#findInput();
    }

    return this.#input;
  }

  #findInput(): HTMLInputElement {
    const slotted =
      this.querySelector('slot')
        ?.assignedElements()
        ?.find(i => i.matches(inputQuery)) ??
      Array.from(this.shadowRoot!.querySelector('slot')?.assignedElements({ flatten: true }) ?? []).find(i =>
        i.matches(inputQuery)
      );
    return (slotted ?? this.querySelector(inputQuery)) as HTMLInputElement;
  }

  /** @private */
  protected get prefixContent(): typeof nothing | TemplateResult {
    return nothing;
  }

  /** @private */
  protected get suffixContent(): typeof nothing | TemplateResult {
    return nothing;
  }

  @hostAttr({ attribute: 'nve-control' }) protected nveControl = '';

  /** @private */
  declare _internals: ElementInternals;

  #layoutWidth?: number;
  #layoutObserver?: ResizeObserver;
  #observers: (MutationObserver | ControlStateCleanup)[] = [];

  protected _associateDatalist = true;

  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-control',
    version: '0.0.0'
  };

  render() {
    return this.nveControl !== 'inline'
      ? html`
          <div internal-host part="_internal-host">
            <slot name="label" part="_label"></slot>
            <div input part="_input">
              ${this.prefixContent}
              <slot></slot>
              ${this.suffixContent}
            </div>
            <slot name="messages" part="_messages"></slot>
          </div>
        `
      : html`
          <div internal-host part="_internal-host">
            <div input part="_input"><slot interaction-state></slot></div>
            <slot name="label" part="_label"></slot>
            <slot name="messages" part="_messages"></slot>
          </div>
        `;
  }

  willUpdate(changedProperties: PropertyValues<this>) {
    super.willUpdate(changedProperties);
    if (changedProperties.has('layout')) {
      this.effectiveLayout = this.#effectiveLayout;
    }
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    appendRootNodeStyle(this, globalStyles);
    this.shadowRoot!.addEventListener('slotchange', this.#syncInput);
    this.#layoutObserver?.observe(this);
    if (this.hasUpdated) this.#syncInput();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.shadowRoot!.removeEventListener('slotchange', this.#syncInput);
    this.#layoutObserver?.disconnect();
    this.#layoutWidth = undefined;
    this.#disconnectInputObservers();
  }

  #syncInput = () => {
    const previous = this.#input;
    this.#input = this.#findInput();
    const inputChanged = previous !== this.#input;
    if (inputChanged) {
      this.#disconnectInputObservers();
      releaseInputValidation(this, this.#messages);
    }

    this.#updateStyleStates();
    if (!this.#input) return;

    this.#layoutObserver ??= setupControlLayoutStates(this, width => this.#syncLayout(width));
    if (this.#observers.length === 0) this.#setupInput();
    this.#updateAssociations();
  };

  get #effectiveLayout(): ControlLayout {
    if (this.#layoutWidth === undefined || this.fitContent) return this.layout;
    return getControlLayout(this.#layoutWidth, this.layout);
  }

  #syncLayout(width: number) {
    this.#layoutWidth = width;
    if (this.fitContent) return;
    this.effectiveLayout = this.#effectiveLayout;
  }

  #disconnectInputObservers() {
    this.#observers.forEach(observer => observer.disconnect());
    this.#observers.length = 0;
  }

  /** Resets control value to initial attribute value and clears any active validation rules. */
  reset() {
    this.#resetInputValue(this.input);
    this.requestUpdate();
    this.dispatchEvent(new CustomEvent('reset', { bubbles: true, composed: true }));
  }

  #resetInputValue(input: ControlInput) {
    if (input instanceof HTMLSelectElement) {
      this.#resetSelectValue(input);
      return;
    }

    if (this.#isCheckedInput(input)) {
      input.checked = input.defaultChecked;
      input.indeterminate = false;
      return;
    }

    input.value =
      input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement
        ? input.defaultValue
        : (input.getAttribute('value') ?? '');
  }

  #resetSelectValue(input: HTMLSelectElement) {
    const hasDefaultSelection = Array.from(input.options).some(option => option.defaultSelected);
    Array.from(input.options).forEach(option => (option.selected = option.defaultSelected));
    if (!input.multiple && !hasDefaultSelection) input.selectedIndex = 0;
  }

  #isCheckedInput(input: ControlInput): input is HTMLInputElement {
    return input instanceof HTMLInputElement && (input.type === 'checkbox' || input.type === 'radio');
  }

  #setupInput() {
    this.#observers.push(
      ...setupControlValidationStates(this, this.#messages),
      ...setupControlStates(this),
      ...setupControlStatusStates(this, this.#messages),
      getAttributeListChanges(this, ['hidden', 'status'], () => this.#updateStyleStates())
    );

    const input = this.input;
    input.showPicker ??= () => input.focus();
  }

  #updateStyleStates() {
    const input = this.input;
    this.toggleAttribute('multiple', input?.multiple ?? false);
    this.toggleAttribute('size', input?.hasAttribute('size') ?? false);
  }

  #updateAssociations() {
    this.#assignLabel();
    associateLabel(this.#label, this.input);
    associateAriaDescribedBy(Array.from(this.#messages), this.input);

    if (this._associateDatalist) {
      associateDataList(this.querySelector<HTMLDataListElement>('datalist')!, this.input);
    }
  }

  #assignLabel() {
    const label =
      this.querySelector('label') ||
      (this.shadowRoot!.querySelector('slot')!
        .assignedNodes({ flatten: true })
        .find((i: Node) => (i as HTMLElement).tagName === 'LABEL') as HTMLLabelElement);
    if (label) {
      label.slot = 'label';
    }
  }

  protected showPicker() {
    try {
      this.input.showPicker();
    } catch {
      //
    }
  }
}
