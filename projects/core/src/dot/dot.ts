// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import { colorStateStyles, statusStateStyles, supportStateStyles } from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Color, Size, SupportStatus, TaskStatus } from '@nvidia-elements/core/internal';

import styles from './dot.css?inline';

/**
 * @element nve-dot
 * @description Signals a status or notification next to another component. Use it alone as a visual marker or add a short label of up to two characters.
 * @documentation https://nvidia.github.io/elements/docs/elements/dot/
 * @since 0.10.0
 * @entrypoint \@nvidia-elements/core/dot
 * @slot - default text content no more than 2 characters in length
 * @cssprop --gap
 * @cssprop --font-size
 * @cssprop --font-weight
 * @cssprop --background
 * @cssprop --color
 * @cssprop --border-radius
 * @cssprop --height
 * @cssprop --width
 * @cssprop --padding
 * @cssprop --border
 * @aria https://developer.mozilla.org/en-US/docs/Web/HTML/Element/img
 */
export class Dot extends LitElement {
  /** Defines visual treatment to represent a ongoing task or support status. */
  @property({ type: String, reflect: true }) status: SupportStatus | TaskStatus;

  /** Determines size of dot relative to provided text. */
  @property({ type: String, reflect: true }) size: Size;

  /** Palette variant for the dot. Takes precedence over status. */
  @property({ type: String, reflect: true }) color?: Color;

  /** Determines the dot shape. Defaults to circle. */
  @property({ type: String, reflect: true }) shape: 'circle' | 'square' = 'circle';

  static styles = useStyles([styles, statusStateStyles, supportStateStyles, colorStateStyles]);

  static readonly metadata = {
    tag: 'nve-dot',
    version: '0.0.0'
  };

  _internals: ElementInternals;

  render() {
    return html`
      <div internal-host>
        <slot @slotchange=${() => this.#updateSlot()}></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'img';
  }

  #updateSlot() {
    this.textContent.length ? this._internals.states.add('has-text') : this._internals.states.delete('has-text');
  }
}
