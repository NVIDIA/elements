// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { css, html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { query } from 'lit/decorators/query.js';

import { popoverStyles, TypeNativePopoverController } from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { PopoverPosition, PopoverAlign, PopoverType } from '@nvidia-elements/core/internal';
import '@nvidia-elements/core/card/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/icon-button/define.js';
import '@nvidia-elements/core/dropdown/define.js';

export default {
  title: 'Internal/Controllers'
};

class PopoverDemo extends LitElement {
  @property({ type: String }) anchor: string | HTMLElement;

  @property({ type: String }) trigger: string | HTMLElement;

  @property({ type: String, reflect: true }) position: PopoverPosition = 'top';

  @property({ type: String, reflect: true }) alignment: PopoverAlign = 'center';

  @property({ type: Boolean }) arrow = true;

  @query('.arrow') popoverArrow: HTMLElement;

  static styles = useStyles([
    popoverStyles,
    css`
      :host {
        --nve-sys-layer-popover-arrow-padding: 6px;
        --nve-sys-layer-popover-arrow-offset: 2px;
        --nve-sys-layer-popover-offset: 2px;
      }

      [internal-host] {
        padding: 18px;
        min-width: 80px;
        text-align: center;
        background: #fff;
        color: #2d2d2d;
      }

      :host::backdrop {
        background: none;
      }

      .arrow {
        width: 12px;
        height: 12px;
        background: #fff;
        position: absolute;
      }
    `
  ]);

  /** @private */
  readonly popoverType: PopoverType = 'auto';

  protected typeNativePopoverController = new TypeNativePopoverController<PopoverDemo>(this);

  /** @private */
  declare _internals: ElementInternals;

  render() {
    return html`
      <div internal-host>
        <div id="content">
          <slot></slot>
        </div>
      </div>
      ${this.arrow ? html`<div class="arrow"></div>` : ''}
    `;
  }
}
customElements.get('ui-popover') || customElements.define('ui-popover', PopoverDemo);

/**
 * @summary Basic popover toggled by a button using the native popovertarget API.
 * @tags test-case
 */
export const Default = {
  render: () => html`
    <style>
      #root-inner {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-direction: column;
        width: 100%;
        height: 100vh;
      }
    </style>
    <ui-popover id="type-popover">popover</ui-popover>
    <nve-button popovertarget="type-popover">toggle</nve-button>
  `
};

/**
 * @summary Popover positioning and alignment options across all anchor and viewport placements.
 * @tags test-case
 */
export const Alignment = {
  render: () => html`
    <nve-card id="card" style="width: 450px; height: 300px;"></nve-card>
    <ui-popover anchor="card" popover-type="manual" position="top" alignment="start">top start</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="top">top center</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="top" alignment="end">top end</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="right" alignment="start">right start</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="right">right center</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="right" alignment="end">right end</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="bottom" alignment="start">bottom start</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="bottom">bottom center</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="bottom" alignment="end">bottom end</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="left" alignment="start">left start</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="left">left center</ui-popover>
    <ui-popover anchor="card" popover-type="manual" position="left" alignment="end">left end</ui-popover>

    <ui-popover popover-type="manual" position="center">center</ui-popover>
    <ui-popover popover-type="manual" position="top" alignment="start">top start</ui-popover>
    <ui-popover popover-type="manual" position="top">top center</ui-popover>
    <ui-popover popover-type="manual" position="top" alignment="end">top end</ui-popover>
    <ui-popover popover-type="manual" position="right" alignment="start">right start</ui-popover>
    <ui-popover popover-type="manual" position="right">right center</ui-popover>
    <ui-popover popover-type="manual" position="right" alignment="end">right end</ui-popover>
    <ui-popover popover-type="manual" position="bottom" alignment="start">bottom start</ui-popover>
    <ui-popover popover-type="manual" position="bottom">bottom center</ui-popover>
    <ui-popover popover-type="manual" position="bottom" alignment="end">bottom end</ui-popover>
    <ui-popover popover-type="manual" position="left" alignment="start">left start</ui-popover>
    <ui-popover popover-type="manual" position="left">left center</ui-popover>
    <ui-popover popover-type="manual" position="left" alignment="end">left end</ui-popover>
  `
};

class MyElement extends LitElement {
  render() {
    return html`
      <div style="width: 250px; height: 100px; resize: both; overflow: scroll; border: 1px solid white;">
        <nve-dropdown id="my-dropdown">dropdown content</nve-dropdown>
        <nve-icon-button id="my-dropdown-anchor" popovertarget="my-dropdown" icon-name="refresh"></nve-icon-button>
      </div>
    `;
  }
}

customElements.get('my-element') || customElements.define('my-element', MyElement);
