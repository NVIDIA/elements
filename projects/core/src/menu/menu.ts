// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { queryAssignedElements } from 'lit/decorators/query-assigned-elements.js';

import { KeyNavigationListController, appendRootNodeStyle, audit } from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Density, KeynavListConfig } from '@nvidia-elements/core/internal';

import type { MenuItem } from './menu-item.js';
import styles from './menu.css?inline';
import globalStyles from './menu.global.css?inline';

/**
 * @element nve-menu
 * @description A menu offers a list of choices to the user, such as a set of actions or functions. Choosing an item in a menu typically opens a sub menu, or invokes a command.
 * @documentation https://nvidia.github.io/elements/docs/elements/menu/
 * @since 0.11.0
 * @entrypoint \@nvidia-elements/core/menu
 * @slot - default slot for `nve-menu-item`
 * @cssprop --padding
 * @cssprop --gap
 * @cssprop --width
 * @cssprop --max-width
 * @cssprop --min-width
 * @cssprop --max-height
 * @event scroll - Fires when the user scrolls the menu list. Throttled to one dispatch per animation frame. `detail: { scrollTop, scrollHeight, clientHeight }`.
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/menubar/
 */
@audit()
export class Menu extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-menu',
    version: '0.0.0',
    children: ['nve-menu-item', 'nve-divider']
  };

  static elementDefinitions = {};

  /**
   * Determines if the menu is in a compact layout. This hides all menu item content except the prefix icon slot.
   */
  @property({ type: String, reflect: true }) density?: Density;

  /** @private */
  get keynavListConfig(): KeynavListConfig {
    return {
      layout: 'vertical',
      items: this.items
    };
  }

  /** @private */
  declare _internals: ElementInternals;

  @queryAssignedElements({ selector: 'nve-menu-item' }) private items!: MenuItem[];

  #keynavController = new KeyNavigationListController(this);
  #knownItems: MenuItem[] = [];

  #scrollRAF: number | null = null;
  #assignedMenuSlot = false;

  #handleScroll = () => {
    if (this.#scrollRAF !== null) return;
    this.#scrollRAF = requestAnimationFrame(() => {
      this.#scrollRAF = null;
      const container = this.shadowRoot?.querySelector<HTMLElement>('[internal-host]');
      if (!container) return;
      const { scrollTop, scrollHeight, clientHeight } = container;
      this.dispatchEvent(
        new CustomEvent('scroll', {
          bubbles: true,
          composed: true,
          detail: { scrollTop, scrollHeight, clientHeight }
        })
      );
    });
  };

  render() {
    return html`
      <div internal-host>
        <slot @slotchange=${this.#syncItems}></slot>
      </div>
    `;
  }

  async firstUpdated() {
    await this.updateComplete;
    this.shadowRoot
      ?.querySelector('[internal-host]')
      ?.addEventListener('scroll', this.#handleScroll, { passive: true });
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'menu';
    appendRootNodeStyle(this, globalStyles);
    if (this.hasUpdated) this.#knownItems = this.items;

    if (this.parentElement?.localName === 'nve-menu-group' && !this.slot) {
      this.slot = 'menu';
      this.#assignedMenuSlot = true;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#knownItems = [];
    if (this.#assignedMenuSlot && this.slot === 'menu') {
      this.slot = '';
    }
    this.#assignedMenuSlot = false;
  }

  #syncItems = () => {
    this.#keynavController.refreshItems(this.#knownItems);
    this.#knownItems = this.items;
  };
}
