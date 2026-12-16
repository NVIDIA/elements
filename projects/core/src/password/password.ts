// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';

import { Control } from '@nvidia-elements/core/forms';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { inputStyles } from '@nvidia-elements/core/input';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ContainerElement } from '@nvidia-elements/core/internal';
import type { I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';

import styles from './password.css?inline';

const i18nDefaults = {
  hide: 'hide',
  show: 'show'
} satisfies I18nDefaults;

/**
 * @element nve-password
 * @description Wraps a native password input for masked text entry. A visibility control lets users reveal or hide what they entered.
 * @documentation https://nvidia.github.io/elements/docs/elements/password/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/password
 * @cssprop --padding
 * @cssprop --font-size
 * @cssprop --height
 * @cssprop --background
 * @cssprop --border-radius
 * @cssprop --border
 * @cssprop --cursor
 * @csspart icon-button - The visibility toggle icon button element
 * @aria https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/password
 */
@scopedRegistry()
export class Password extends Control implements ContainerElement {
  protected override get i18nDefaults(): I18nDefaults {
    return i18nDefaults;
  }

  /**
   * Reduces the visual container for a minimal borderless appearance while preserving whitespace bounds.
   * Use when embedding within another container such as a toolbar.
   */
  @property({ type: String, reflect: true }) container?: 'flat';

  @state() private pressed = false;

  static styles = useStyles([...Control.styles, inputStyles, styles]);

  static readonly metadata = {
    tag: 'nve-password',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton
  };

  protected get suffixContent() {
    return html`<nve-icon-button
      part="icon-button"
      @click=${() => this.#toggleVisibility()}
      .pressed=${this.pressed}
      .iconName=${this.pressed ? 'eye-hidden' : 'eye'}
      container="inline"
      .ariaLabel=${this.pressed ? this.i18n.hide : this.i18n.show}></nve-icon-button>`;
  }

  #toggleVisibility() {
    this.pressed = !this.pressed;
    this.input.type = this.pressed ? 'text' : 'password';
  }
}
