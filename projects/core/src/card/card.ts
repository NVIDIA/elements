// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import type { ContainerElement } from '@nvidia-elements/core/internal';
import { audit, hostAttr } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import cardStyleSheet from './card.css?inline';
import cardHeaderStyleSheet from './card-header.css?inline';
import cardContentStyleSheet from './card-content.css?inline';
import cardFooterStyleSheet from './card-footer.css?inline';

/**
 * @element nve-card
 * @description Groups content about a single entity. Compose a card with a header, body, and footer to keep its summary, details, and actions together.
 * @documentation https://nvidia.github.io/elements/docs/elements/card/
 * @since 0.1.3
 * @entrypoint \@nvidia-elements/core/card
 * @slot - use `<nve-card-header>`,`<nve-card-content>`,`<nve-card-footer>` for card content layout
 * @cssprop --background
 * @cssprop --color
 * @cssprop --border-radius
 * @cssprop --box-shadow
 * @cssprop --border
 * @cssprop --border-bottom - Border along the bottom edge of the card.
 * @aria https://github.com/w3c/aria-practices/issues
 */
@audit()
export class Card extends LitElement implements ContainerElement {
  /** flat (embed into parent container) or full (width of viewport) */
  @property({ type: String, reflect: true }) container?: 'flat' | 'full';

  static styles = useStyles([cardStyleSheet]);

  static readonly metadata = {
    tag: 'nve-card',
    version: '0.0.0'
  };

  render() {
    return html`
      <div internal-host>
        <slot name="header"></slot>

        <slot></slot>

        <slot name="footer"></slot>
      </div>
    `;
  }
}

/**
 * @element nve-card-header
 * @description Displays the title and optional actions at the top of a card, establishing the card's identity and purpose.
 * @documentation https://nvidia.github.io/elements/docs/elements/card/
 * @since 0.1.3
 * @entrypoint \@nvidia-elements/core/card
 * @slot - Card title, supporting text, and optional action controls.
 * @cssprop --padding
 * @cssprop --border-bottom
 * @cssprop --line-height
 * @cssprop --gap
 * @cssprop --min-height - Lower height limit for the card header.
 * @aria https://github.com/w3c/aria-practices/issues
 */
export class CardHeader extends LitElement {
  static styles = useStyles([cardHeaderStyleSheet]);

  static readonly metadata = {
    tag: 'nve-card-header',
    version: '0.0.0',
    parents: ['nve-card']
  };

  /** @private */
  @hostAttr() slot = 'header';

  render() {
    return html`
      <header internal-host>
        <div class="content">
          <slot></slot>
        </div>
      </header>
    `;
  }
}

/**
 * @element nve-card-content
 * @description Contains the primary body content of a card, providing a structured region for the main information or media.
 * @documentation https://nvidia.github.io/elements/docs/elements/card/
 * @since 0.1.3
 * @entrypoint \@nvidia-elements/core/card
 * @slot - This is a default/unnamed slot for card content
 * @cssprop --padding
 * @aria https://github.com/w3c/aria-practices/issues
 */
export class CardContent extends LitElement {
  static styles = useStyles([cardContentStyleSheet]);

  static readonly metadata = {
    tag: 'nve-card-content',
    version: '0.0.0',
    parents: ['nve-card']
  };

  render() {
    return html`
      <slot></slot>
    `;
  }
}

/**
 * @element nve-card-footer
 * @description Provides a designated area at the bottom of a card for actions, metadata, or supplementary information.
 * @documentation https://nvidia.github.io/elements/docs/elements/card/
 * @since 0.1.3
 * @entrypoint \@nvidia-elements/core/card
 * @slot - This is a default/unnamed slot for card footer content
 * @cssprop --padding
 * @cssprop --border-top
 * @cssprop --min-height - Lower height limit for the card footer.
 * @aria https://github.com/w3c/aria-practices/issues
 */
export class CardFooter extends LitElement {
  static styles = useStyles([cardFooterStyleSheet]);

  static readonly metadata = {
    tag: 'nve-card-footer',
    version: '0.0.0',
    parents: ['nve-card']
  };

  /** @private */
  @hostAttr() slot = 'footer';

  render() {
    return html`
      <footer internal-host>
        <slot></slot>
      </footer>
    `;
  }
}
