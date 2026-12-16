// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { ProgressRing } from '@nvidia-elements/core/progress-ring';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import styles from './page-loader.css?inline';

/**
 * @element nve-page-loader
 * @description Page Loader displays a full-page loading indicator. It opens by default. Use the `hidden` attribute or property to control its visibility.
 * @documentation https://nvidia.github.io/elements/docs/elements/page-loader/
 * @since 0.19.0
 * @entrypoint \@nvidia-elements/core/page-loader
 * @slot - Loading status text displayed with the progress indicator.
 * @cssprop --gap
 * @cssprop --animation-duration - Duration of page loader open/close animations
 * @csspart progress-ring - The progress ring element
 * @aria https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/progressbar_role
 */
@scopedRegistry()
export class PageLoader extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-page-loader',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [ProgressRing.metadata.tag]: ProgressRing
  };

  @property({ type: String, reflect: true }) override popover: string | null = 'auto';

  /** Hides the page loader when true. */
  @property({ type: Boolean, reflect: true }) override hidden = false;

  render() {
    return html`
      <div internal-host>
        <nve-progress-ring part="progress-ring" status="accent" size="xl"></nve-progress-ring>
        <slot></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('toggle', this.#syncHidden);
    if (this.hasUpdated) this.#syncVisibility();
  }

  disconnectedCallback() {
    this.removeEventListener('toggle', this.#syncHidden);
    super.disconnectedCallback();
  }

  protected updated(changedProperties: PropertyValues<this>) {
    if (changedProperties.has('hidden') || changedProperties.has('popover')) {
      this.#syncVisibility();
    }
  }

  #syncVisibility() {
    if (this.isConnected && this.hasAttribute('popover')) {
      this.togglePopover(!this.hidden);
    }
  }

  #syncHidden = (event: Event) => {
    if (event.target === this) this.hidden = !this.matches(':popover-open');
  };
}
