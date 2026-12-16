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

import styles from './search.css?inline';

/**
 * @element nve-search
 * @description Wraps a native search input for entering a query. Use it to collect search text alongside the application logic that filters or retrieves results.
 * @documentation https://nvidia.github.io/elements/docs/elements/search/
 * @since 0.3.0
 * @entrypoint \@nvidia-elements/core/search
 * @cssprop --padding
 * @cssprop --font-size
 * @cssprop --height
 * @cssprop --background
 * @cssprop --border-radius
 * @cssprop --border
 * @cssprop --cursor
 * @csspart icon-button - The icon button element
 * @aria https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/search
 */
@scopedRegistry()
export class Search extends Control implements ContainerElement {
  /**
   * Reduces the visual container for a minimal borderless appearance while preserving whitespace bounds.
   * Use when embedding within another container such as a toolbar.
   */
  @property({ type: String, reflect: true }) container?: 'flat';

  /**
   * Sets the rounded visual style of the input.
   */
  @property({ type: Boolean, reflect: true }) rounded = false;

  static styles = useStyles([...Control.styles, inputStyles, styles]);

  static readonly metadata = {
    tag: 'nve-search',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton
  };

  protected get prefixContent() {
    return html`<nve-icon-button
      part="icon-button"
      icon-name="search"
      container="inline"
      aria-hidden="true"
      readonly></nve-icon-button>`;
  }
}
