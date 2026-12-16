// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';

import { Button } from '@nvidia-elements/core/button';
import { Icon } from '@nvidia-elements/core/icon';
import { Toast } from '@nvidia-elements/core/toast';
import { Tooltip } from '@nvidia-elements/core/tooltip';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './copy-button.css?inline';

const i18nDefaults = {
  copy: 'copy',
  copied: 'copied'
} satisfies I18nDefaults;

/**
 * @element nve-copy-button
 * @description Copies a supplied text value to the clipboard when you set `behavior-copy`. Use the default slot to label the action and the icon slot to customize its icon.
 * @documentation https://nvidia.github.io/elements/docs/elements/copy-button/
 * @since 1.1.4
 * @entrypoint \@nvidia-elements/core/copy-button
 * @slot - Text label displayed before the copy icon.
 * @slot icon - slot for custom icon
 * @cssprop --color
 * @cssprop --background
 * @cssprop --border-radius
 * @cssprop --padding
 * @cssprop --height
 * @cssprop --min-width
 * @cssprop --font-size
 * @cssprop --line-height
 * @csspart icon - The icon element
 * @csspart toast - The toast notification element
 * @csspart tooltip - The tooltip element
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/button/
 *
 */
@scopedRegistry()
export class CopyButton extends Button {
  @state() private copied = false;

  @state() private showToast = false;

  @state() private showTooltip = false;

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /**
   * Enables internal string values to update for internationalization.
   */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  /**
   * Determines if the copy button should auto write to clipboard by the trigger.
   */
  @property({ type: Boolean, reflect: true, attribute: 'behavior-copy' }) behaviorCopy: boolean;

  /**
   * Defines the value that copies to the user clipboard. Use `aria-label` to set the tooltip hint.
   */
  @property({ type: String }) value: string;

  static styles = useStyles([...Button.styles, styles]);

  static readonly metadata = {
    tag: 'nve-copy-button',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [Icon.metadata.tag]: Icon,
    [Toast.metadata.tag]: Toast,
    [Tooltip.metadata.tag]: Tooltip
  };

  render() {
    return html`
      <div id="btn" internal-host interaction-state focus-within>
        <slot></slot>
        ${
          this.copied
            ? html`<nve-icon
                part="icon"
                name="check"
                status="success"
                .size=${this.size}
                aria-hidden="true"></nve-icon>`
            : html`<slot name="icon"
                ><nve-icon part="icon" name="copy" .size=${this.size} aria-hidden="true"></nve-icon
              ></slot>`
        }
      </div>
      ${this.showToast ? html`<nve-toast part="toast" @close=${this.#close} status="success" anchor="btn" position="top" close-timeout="1500">${this.i18n.copied}</nve-toast>` : nothing}
      ${this.showTooltip && !this.showToast ? html`<nve-tooltip part="tooltip" exportparts="arrow:tooltip-arrow" anchor="btn">${this.ariaLabel ?? this.i18n.copy}</nve-tooltip>` : nothing}
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('click', this.#copy);
    this.addEventListener('mouseenter', this.#openTooltip);
    this.addEventListener('mouseleave', this.#closeTooltip);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this.#copy);
    this.removeEventListener('mouseenter', this.#openTooltip);
    this.removeEventListener('mouseleave', this.#closeTooltip);
  }

  #copy = () => {
    if (this.behaviorCopy) {
      navigator.clipboard
        .writeText(this.value)
        .then(() => {
          this.showToast = true;
          this.copied = true;
        })
        .catch(err => {
          this.showToast = false;
          console.error(err);
        });
    }
  };

  #close() {
    this.showToast = false;
    this.copied = false;
    this.showTooltip = false;
  }

  #openTooltip = () => {
    this.showTooltip = true;
  };

  #closeTooltip = () => {
    this.showTooltip = false;
  };
}
