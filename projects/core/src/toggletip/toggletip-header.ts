// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './toggletip-header.css?inline';

/**
 * @element nve-toggletip-header
 * @description Displays a title or contextual label above the body of a toggletip. Use the header to identify the help or information shown below it.
 * @documentation https://nvidia.github.io/elements/docs/elements/toggletip/
 * @since 0.38.0
 * @entrypoint \@nvidia-elements/core/toggletip
 * @slot - default slot for the toggletip header
 * @cssprop --border-bottom
 * @cssprop --padding
 * @cssprop --border-radius
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/
 */
export class ToggletipHeader extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-toggletip-header',
    version: '0.0.0',
    parents: ['nve-toggletip']
  };

  render() {
    return html`
      <div internal-host>
        <slot></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    this.slot = 'header';
  }
}
