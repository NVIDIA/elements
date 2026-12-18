// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { property } from 'lit/decorators/property.js';
import type { Size } from '@nvidia-elements/core/internal';
import { removeEmptySlotWhitespace } from '@nvidia-elements/core/internal';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { Button } from '@nvidia-elements/core/button';
import type { IconName } from '@nvidia-elements/core/icon';
import { Icon } from '@nvidia-elements/core/icon';
import styles from './icon-button.css?inline';

/**
 * @element nve-icon-button
 * @description Uses an icon as the visible button label. Provide an accessible name that describes the action and choose a named icon or supply custom icon content.
 * @documentation https://nvidia.github.io/elements/docs/elements/icon-button/
 * @since 0.2.1
 * @entrypoint \@nvidia-elements/core/icon-button
 * @slot - default slot for custom icons
 * @cssprop --border-radius
 * @cssprop --padding
 * @cssprop --line-height
 * @cssprop --gap
 * @cssprop --height
 * @cssprop --width
 * @cssprop --font-size
 * @cssprop --color
 * @cssprop --background
 * @csspart icon - The icon element
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/button/
 */
@scopedRegistry()
export class IconButton extends Button {
  /**
   * A built-in icon name, a name registered with `Icon.add()` in `namespace:name` form, or a URL ending in `.svg`.
   */
  @property({ type: String, attribute: 'icon-name' }) iconName: IconName | `${string}:${string}` | `${string}.svg`;

  /**
   * Sets the direction of the icon.
   * Only supported by expand-panel/collapse-panel (horizontal axis) and arrow/caret/chevron icons (4-directions)
   */
  @property({ type: String, reflect: true }) direction: 'up' | 'down' | 'left' | 'right';

  /**
   * Sets size of the icon button.
   * - `xs` - Extra small size with 24px square bounds and the small icon size.
   */
  @property({ type: String, reflect: true }) size?: Size | 'xs';

  /**
   * Selects the outline or solid form of the named icon. Solid icons use an optional `-solid` asset and fall back to
   * the outline form when that asset is unavailable.
   */
  @property({ type: String }) appearance?: 'outline' | 'solid';

  static styles = useStyles([...Button.styles, styles]);

  static readonly metadata = {
    tag: 'nve-icon-button',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [Icon.metadata.tag]: Icon
  };

  render() {
    return html`
      <div internal-host interaction-state focus-within aria-hidden="true">
        <slot @slotchange=${(e: Event) => removeEmptySlotWhitespace(e.target as HTMLSlotElement)}>
          <nve-icon .name=${this.iconName} .appearance=${this.appearance} .direction=${this.direction} .size=${this.size === 'xs' ? 'sm' : this.size} aria-hidden="true" part="icon"></nve-icon>
        </slot>
      </div>
      <slot name="anchor"></slot>
    `;
  }
}
