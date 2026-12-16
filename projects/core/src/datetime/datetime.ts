// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { property } from 'lit/decorators/property.js';

import { Control } from '@nvidia-elements/core/forms';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { inputStyles } from '@nvidia-elements/core/input';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ContainerElement } from '@nvidia-elements/core/internal';
import type { I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';

import styles from './datetime.css?inline';

const i18nDefaults = {
  expand: 'expand'
} satisfies I18nDefaults;

/**
 * @element nve-datetime
 * @description Lets users enter or pick a local date and time through a native input. Use it for schedules that collect a date and time together.
 * @documentation https://nvidia.github.io/elements/docs/elements/datetime/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/datetime
 * @cssprop --padding
 * @cssprop --font-size
 * @cssprop --height
 * @cssprop --background
 * @cssprop --color
 * @cssprop --border-radius
 * @cssprop --border
 * @cssprop --border-bottom
 * @cssprop --cursor
 * @cssprop --font-weight
 * @cssprop --width
 * @cssprop --max-width
 * @cssprop --min-width
 * @csspart icon-button - The calendar icon button element
 * @aria https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/datetime-local
 */
@scopedRegistry()
export class Datetime extends Control implements ContainerElement {
  protected override get i18nDefaults(): I18nDefaults {
    return i18nDefaults;
  }

  /**
   * Reduces the visual container for a minimal borderless appearance while preserving whitespace bounds.
   * Use when embedding within another container such as a toolbar.
   */
  @property({ type: String, reflect: true }) container?: 'flat';

  static styles = useStyles([...Control.styles, inputStyles, styles]);

  static readonly metadata = {
    tag: 'nve-datetime',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton
  };

  protected get suffixContent() {
    return html`<nve-icon-button
      part="icon-button"
      .ariaLabel=${this.i18n.expand}
      icon-name="calendar"
      container="inline"
      @click=${this.showPicker}></nve-icon-button>`;
  }
}
