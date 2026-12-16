// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';

import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Size } from '@nvidia-elements/core/internal';

import styles from './progress-dot.css?inline';

const i18nDefaults = {
  loading: 'loading'
} satisfies I18nDefaults;

/**
 * @element nve-progress-dot
 * @description An inline visual indicator that shows the progress of an ongoing task with an unknown completion percentage.
 * @documentation https://nvidia.github.io/elements/docs/elements/progress-dot/
 * @since 2.16.0
 * @entrypoint \@nvidia-elements/core/progress-dot
 * @cssprop --color - Dot color. Defaults to the inherited text color.
 * @cssprop --width - Indicator width.
 * @cssprop --height - Indicator height.
 * @cssprop --animation-duration - Duration of one animation cycle. A zero duration with a time unit keeps the dots static.
 * @aria https://www.w3.org/TR/wai-aria-1.2/#progressbar
 */
export class ProgressDot extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-progress-dot',
    version: '0.0.0'
  };

  /** @private */
  declare _internals: ElementInternals;

  /** Controls the indicator size. */
  @property({ type: String, reflect: true }) size: Size = 'md';

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /** Enables updating the default loading label for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  render() {
    return html`
      <div internal-host>
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="5" cy="18" r="3"></circle>
          <circle cx="18" cy="18" r="3"></circle>
          <circle cx="31" cy="18" r="3"></circle>
        </svg>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'progressbar';
  }

  updated(props: PropertyValues<this>) {
    super.updated(props);
    this._internals.ariaLabel = this.i18n.loading ?? null;
  }
}
