// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { property } from 'lit/decorators/property.js';

import { Control } from '@nvidia-elements/core/forms';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { inputStyles } from '@nvidia-elements/core/input';
import { appendRootNodeStyle, openEyeDropper } from '@nvidia-elements/core/internal';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ContainerElement } from '@nvidia-elements/core/internal';
import type { I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';

import styles from './color.css?inline';
import globalStyles from './color.global.css?inline';

const i18nDefaults = {
  expand: 'expand'
} satisfies I18nDefaults;

/**
 * @element nve-color
 * @description Lets users choose a color with a native color input. Use it in a form to collect a color value, or sample a color from the screen in supported browsers.
 * @documentation https://nvidia.github.io/elements/docs/elements/color/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/color
 * @cssprop --cursor
 * @csspart icon-button - The eye dropper icon button element
 * @aria https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/color
 */
@scopedRegistry()
export class Color extends Control implements ContainerElement {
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
    tag: 'nve-color',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton
  };

  protected get suffixContent() {
    return html`<nve-icon-button
      part="icon-button"
      .role=${'button'}
      .ariaLabel=${this.i18n.expand}
      icon-name="dropper"
      container="inline"
      @click=${() => this.#select()}></nve-icon-button>`;
  }

  connectedCallback() {
    super.connectedCallback();
    appendRootNodeStyle(this, globalStyles);
    if (this.input.value === '#000000') {
      const color = getComputedStyle(this).getPropertyValue('--background').trim();
      if (color.includes('#')) {
        this.input.value = color;
      }
    }
  }

  async #select() {
    this.input.value = await openEyeDropper();
    this.input.dispatchEvent(new Event('input', { bubbles: true }));
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
