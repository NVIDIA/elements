// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';

import { hostAttr } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './page-panel-header.css?inline';

/**
 * @element nve-page-panel-header
 * @description Displays a title and contextual controls at the top of a page panel. Use it to identify the content and offer actions specific to that panel.
 * @documentation https://nvidia.github.io/elements/docs/elements/page/
 * @entrypoint \@nvidia-elements/core/page
 * @since 1.15.0
 * @slot - default slot for the page panel header
 * @cssprop --border-bottom
 * @cssprop --min-height
 * @cssprop --padding
 * @aria https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/region_role
 *
 */
export class PagePanelHeader extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-page-panel-header',
    version: '0.0.0',
    parents: ['nve-page-panel']
  };

  /** @private */
  @hostAttr() slot = 'header';

  render() {
    return html`
      <div internal-host>
        <slot></slot>
      </div>
    `;
  }
}
