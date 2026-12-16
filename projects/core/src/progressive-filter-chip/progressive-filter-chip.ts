// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';

import { Date } from '@nvidia-elements/core/date';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { Input } from '@nvidia-elements/core/input';
import { appendRootNodeStyle, generateId, TypeClosableController, typeSSR } from '@nvidia-elements/core/internal';
import { Select } from '@nvidia-elements/core/select';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './progressive-filter-chip.css?inline';
import globalStyles from './progressive-filter-chip.global.css?inline';

const i18nDefaults = {
  close: 'close'
} satisfies I18nDefaults;

/**
 * @element nve-progressive-filter-chip
 * @description Presents a filter as a chip that can contain inputs, selects, or other controls. Use the close action when users can remove the filter.
 * @documentation https://nvidia.github.io/elements/docs/elements/progressive-filter-chip/
 * @since 0.16.0
 * @entrypoint \@nvidia-elements/core/progressive-filter-chip
 * @slot - `input`, `select`, `nve-button`, or other `[nve-control]` elements used to build the filter.
 * @event close - Dispatched when the filter chip closes.
 * @cssprop --gap
 * @cssprop --border-radius
 * @cssprop --border
 * @cssprop --background
 * @cssprop --font-weight
 * @cssprop --padding
 * @cssprop --width
 * @csspart select - The select element
 * @csspart date - The date input element
 * @csspart input - The input element
 * @csspart icon-button - The icon button element
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/
 */
@typeSSR()
@scopedRegistry()
export class ProgressiveFilterChip extends LitElement {
  static readonly metadata = {
    tag: 'nve-progressive-filter-chip',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [Input.metadata.tag]: Input,
    [Select.metadata.tag]: Select,
    [Date.metadata.tag]: Date,
    [IconButton.metadata.tag]: IconButton
  };

  /** Determines if a close button should render within filter chip */
  @property({ type: Boolean }) closable: boolean;

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /** Enables updating internal string values for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  @state() private inputs: Element[] = [];

  static styles = useStyles([styles]);

  #typeClosableController = new TypeClosableController(this);

  /** @private */
  declare _internals: ElementInternals;

  #getControlTemplate(el: Element) {
    const slot = html`<slot name=${el.slot} @slotchange=${this.#removeItem}></slot>`;
    if (el.tagName === 'SELECT') {
      return html`<nve-select part="select" multiple-overflow ?fit-text=${!(el as HTMLSelectElement).multiple}
        >${slot}</nve-select
      >`;
    } else if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'date') {
      return html`<nve-date part="date">${slot}</nve-date>`;
    } else if (el.tagName === 'INPUT') {
      return html`<nve-input part="input">${slot}</nve-input>`;
    } else {
      return slot;
    }
  }

  render() {
    return html`
      <div internal-host>
        ${this.inputs.map(el => this.#getControlTemplate(el))}
        ${this.closable ? html`<nve-icon-button part="icon-button" exportparts="icon:icon-button-icon" @click=${() => this.#typeClosableController.close()} .ariaLabel=${this.i18n.close} icon-name="cancel"></nve-icon-button>` : nothing}
      </div>
      <slot hidden-slot @slotchange=${this.#createItems}></slot>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'toolbar';
    this.setAttribute('nve-control', '');
    appendRootNodeStyle(this, globalStyles);
  }

  #removeItem(e: Event) {
    if (!(e.target as HTMLSlotElement).assignedElements().length) {
      this.#resetItems();
    }
  }

  #createItems(e: Event) {
    if (e.target && (e.target as HTMLSlotElement).assignedElements().length) {
      this.#resetItems();
      const items = Array.from(
        this.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([name])')!.assignedElements()
      ).filter(i => i.matches('input, select, nve-button, [nve-control]'));
      items.forEach(i => (i.slot = generateId()));
      this.inputs = items.length ? items : this.inputs;
    }
  }

  #resetItems() {
    Array.from(this.shadowRoot!.querySelectorAll('slot'))
      .flatMap(i => i.assignedElements())
      .forEach(i => (i.slot = ''));
  }
}
