// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { ButtonFormControlMixin } from '@nvidia-elements/forms/mixins';
import type { Interaction, Size } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import styles from './button.css?inline';

/**
 * @element nve-button
 * @description A button is a widget that enables users to trigger an action or event, such as submitting a form, opening a dialog, canceling an action, or performing a delete operation.
 * @documentation https://nvidia.github.io/elements/docs/elements/button/
 * @since 0.1.3
 * @entrypoint \@nvidia-elements/core/button
 * @slot - slot for button text content or icon, icon placement depends on whether `icon` appears before or after text content.
 * @cssprop --background
 * @cssprop --color
 * @cssprop --padding
 * @cssprop --border
 * @cssprop --border-radius
 * @cssprop --font-weight
 * @cssprop --font-size
 * @cssprop --text-decoration
 * @cssprop --text-align
 * @cssprop --cursor
 * @cssprop --gap
 * @cssprop --height
 * @cssprop --text-transform
 * @cssprop --line-height
 * @cssprop --width
 * @cssprop --min-width
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/button/
 */
export class Button extends ButtonFormControlMixin(LitElement) {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-button',
    version: '0.0.0'
  };

  /**
   * Determines the container of the button. Flat suits nesting within other containers or more muted style. Inline suits inline content such as text.
   */
  @property({ type: String, reflect: true }) container?: 'flat' | 'inline';

  /**
   * Determines size of the button.
   * - `xs` - Extra small size with a 24px height and unchanged text and icon sizes.
   */
  @property({ type: String, reflect: true }) size?: Size | 'xs';

  /**
   * The Interaction type provides a way to show the intended use case for a button or other interactive element. This can help users quickly understand what each interaction will do and reduce the potential for confusion or errors.
   */
  @property({ type: String, reflect: true }) interaction: Interaction;

  render() {
    return html`
      <div internal-host interaction-state focus-within>
        <slot></slot>
      </div>
    `;
  }
}
