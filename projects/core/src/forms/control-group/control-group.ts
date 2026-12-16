// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import {
  associateAriaLabel,
  associateAriaDescribedBy,
  associateControlGroup,
  hostAttr
} from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ControlLayout } from '@nvidia-elements/core/internal';

import type { ControlMessage } from '../control-message/control-message.js';
import { getControlLayout, setupControlLayoutStates } from '../utils/layout.js';
import {
  setupControlStatusStates,
  setupControlGroupStates,
  inputQuery,
  type ControlStateCleanup
} from '../utils/states.js';
import styles from './control-group.css?inline';

/**
 * @element nve-control-group
 * @description Groups related form controls under a shared label and validation context for semantically linked inputs.
 * @documentation https://nvidia.github.io/elements/docs/elements/control/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/forms
 * @slot - Control input elements
 * @slot label - The group's `<label>` element. The group assigns it automatically.
 * @slot messages - Validation and supporting messages. Child `<nve-control-message>` elements assign themselves to this slot.
 * @cssprop --color
 * @cssprop --label-color
 * @cssprop --label-text-transform
 * @cssprop --label-font-weight
 * @cssprop --label-font-size
 * @cssprop --opacity - Alpha multiplier for the group and its slotted fields.
 * @aria https://developer.mozilla.org/en-US/docs/Web/API/ElementInternals
 * @package true
 */
export class ControlGroup extends LitElement {
  /** Sets the preferred control layout. */
  @property({ type: String }) layout: ControlLayout;

  @hostAttr({ attribute: '_effective-layout' }) protected effectiveLayout: ControlLayout;

  /** Set the visual prominence of the control group */
  @property({ type: String, reflect: true }) prominence: 'muted';

  /** Returns the label associated with the control group. */
  get label() {
    return this.querySelector?.<HTMLLabelElement>('label');
  }

  /** Returns the input elements associated with the control group. */
  get inputs() {
    return this.querySelectorAll ? Array.from(this.querySelectorAll<HTMLInputElement>(inputQuery)) : [];
  }

  get #messages() {
    return this.querySelectorAll ? Array.from(this.querySelectorAll<ControlMessage>('nve-control-message')) : [];
  }

  #layoutWidth?: number;
  #layoutObserver?: ResizeObserver;
  #observers: (MutationObserver | ControlStateCleanup)[] = [];

  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-control-group',
    version: '0.0.0'
  };

  /** @private */
  declare _internals: ElementInternals;

  render() {
    return html`
      <div internal-host class="${this.#messages.length ? '' : 'no-messages'} ${this.label ? '' : 'no-label'}">
        <slot name="label"></slot>
        <slot class="input-slot"></slot>
        <slot name="messages"></slot>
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
    this._internals.role = 'group';
    this.#layoutObserver?.observe(this);
  }

  firstUpdated(props: PropertyValues<this>) {
    super.firstUpdated(props);
    this.#observers = [setupControlGroupStates(this), ...setupControlStatusStates(this, this.#messages)];
    this.#layoutObserver = setupControlLayoutStates(this, width => this.#syncLayout(width));
    this.#updateAssociations();
    this.shadowRoot!.addEventListener('slotchange', () => this.#updateAssociations());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#layoutObserver?.disconnect();
    this.#layoutWidth = undefined;
    this.#observers.forEach(observer => observer.disconnect());
  }

  get #effectiveLayout(): ControlLayout {
    if (this.#layoutWidth === undefined) return this.layout;
    return getControlLayout(this.#layoutWidth, this.layout);
  }

  #syncLayout(width: number) {
    this.#layoutWidth = width;
    this.effectiveLayout = this.#effectiveLayout;
  }

  #updateAssociations() {
    this.#assignLabel();
    associateAriaLabel(this.label as HTMLElement, this);
    associateAriaDescribedBy(Array.from(this.querySelectorAll<ControlMessage>('nve-control-message')), this);
    associateControlGroup(Array.from(this.inputs));
  }

  #assignLabel() {
    if (this.label) {
      this.label.slot = 'label';
    }
  }
}
