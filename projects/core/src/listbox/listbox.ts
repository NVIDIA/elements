// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { property } from 'lit/decorators.js';

import { Control } from '@nvidia-elements/core/forms';
import { appendRootNodeStyle } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './listbox.css?inline';
import globalStyles from './listbox.global.css?inline';

/**
 * @element nve-listbox
 * @description Wraps a native select to show options inline in single- or multi-select mode. Browsers with customizable listboxes render options as cards. Other browsers show a classic listbox.
 * @documentation https://nvidia.github.io/elements/docs/elements/listbox/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/core/listbox
 * @slot - Native select in listbox mode.
 * @cssprop --control-height - Lower bound for the block size of the control.
 * @aria https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Customizable_select_listboxes
 * @stable false
 */
export class Listbox extends Control {
  static styles = useStyles([...Control.styles, styles]);

  static readonly metadata = {
    tag: 'nve-listbox',
    version: '0.0.0'
  };

  /** Set `no-indicator` to hide the checkbox or radio indicator on option cards. Selected cards still show an accent border. */
  @property({ type: Boolean, attribute: 'no-indicator', reflect: true }) noIndicator = false;

  connectedCallback() {
    super.connectedCallback();
    appendRootNodeStyle(this, globalStyles);
  }
}
