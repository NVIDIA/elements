// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { query } from 'lit/decorators/query.js';

import { IconButton } from '@nvidia-elements/core/icon-button';
import {
  audit,
  clickOutsideElementBounds,
  excessiveInstanceLimit,
  popoverStyles,
  TypeNativePopoverController
} from '@nvidia-elements/core/internal';
import { popoverInterest } from '@nvidia-elements/forms/internal';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { PopoverAlign, PopoverPosition, PopoverType } from '@nvidia-elements/core/internal';

import { hasOpenPopover } from '../internal/controllers/type-native-popover.utils.js';
import styles from './dropdown.css?inline';

const i18nDefaults = {
  close: 'close'
} satisfies I18nDefaults;

/**
 * @element nve-dropdown
 * @description Dropdown for interactive navigation or form controls. Use `interestfor` to preview the dropdown and `popovertarget` or a popover command to open it.
 * @documentation https://nvidia.github.io/elements/docs/elements/dropdown/
 * @since 0.6.0
 * @entrypoint \@nvidia-elements/core/dropdown
 * @event beforetoggle - Dispatched on a popover just before showing or hiding.
 * @event toggle - Dispatched on a popover element just after showing or hiding.
 * @event open - Dispatched when the dropdown opens.
 * @event close - Dispatched when the dropdown closes.
 * @slot - default slot for dropdown content
 * @cssprop --border
 * @cssprop --border-radius
 * @cssprop --background
 * @cssprop --color
 * @cssprop --padding
 * @cssprop --box-shadow
 * @cssprop --width
 * @cssprop --min-width
 * @cssprop --gap
 * @cssprop --arrow-transform - Transform applied to the popover arrow
 * @cssprop --animation-duration - Duration of the dropdown close animation
 * @csspart icon-button - The close icon button element
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/menubar/
 */
@audit({ excessiveInstanceLimit })
@scopedRegistry()
export class Dropdown extends LitElement {
  static styles = useStyles([popoverStyles, styles]);

  static readonly metadata = {
    tag: 'nve-dropdown',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton
  };

  /**
   * (optional) By default the popover will automatically anchor itself relative to the trigger element.
   * Pass an optional custom anchor element as an idref string within the same render root or a HTMLElement DOM reference.
   */
  @property({ type: String }) anchor: string | HTMLElement;

  /**
   * @deprecated Use the popover API instead.
   * The trigger defines what element triggers an `open` interaction event.
   * A trigger can accept a idref string within the same render root or a HTMLElement DOM reference.
   */
  @property({ type: String }) trigger: string | HTMLElement;

  /**
   * Sets the side position of the popover relative to the provided anchor element.
   */
  @property({ type: String, reflect: true }) position: PopoverPosition = 'bottom';

  /**
   * Sets the alignment of the popover relative to the provided anchor element.
   * If an arrow exists the alginment will be relative to the arrow against the anchor.
   */
  @property({ type: String, reflect: true }) alignment: PopoverAlign = 'start';

  /**
   * @deprecated Use the popover API instead.
   * Determines if popover visibility behavior should be automatically controlled by the trigger.
   */
  @property({ type: Boolean, reflect: true, attribute: 'behavior-trigger' }) behaviorTrigger: boolean;

  /**
   * Determines if a close button should render within dropdown. Non-closable
   * dropdowns suit menu or selection patterns.
   */
  @property({ type: Boolean }) closable = false;

  /**
   * Determines if an arrow renders.
   */
  @property({ type: Boolean }) arrow = false;

  /** @private */
  @property({ type: Boolean, reflect: true }) modal = true;

  /** @private */
  @property({ type: String, attribute: 'popover-type' }) popoverType: PopoverType = 'auto';

  /** @private */
  declare _internals: ElementInternals;

  /** @private */
  @query('.arrow') popoverArrow: HTMLElement;

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);
  #outsideDismissal?: AbortController;

  protected typeNativePopoverController = new TypeNativePopoverController<Dropdown>(this);

  /** @private */
  get popoverDismissible() {
    // Standalone manual dropdowns handle dismissal at document level.
    return this.modal && !this.#isStandaloneManualOpen();
  }

  /**
   * Enables internal string values to update for internationalization.
   */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('toggle', this.#syncOutsideDismissal);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('toggle', this.#syncOutsideDismissal);
    this.#outsideDismissal?.abort();
    this.#outsideDismissal = undefined;
  }

  #isStandaloneManualOpen() {
    return (
      this.popover === 'manual' && !(popoverInterest in this && this[popoverInterest]) && this.matches(':popover-open')
    );
  }

  #syncOutsideDismissal = () => {
    this.#outsideDismissal?.abort();
    this.#outsideDismissal = undefined;
    if (!this.#isStandaloneManualOpen()) return;

    this.#outsideDismissal = new AbortController();
    const options = { capture: true, signal: this.#outsideDismissal.signal };
    let outsidePointer: number | undefined;
    this.ownerDocument.addEventListener(
      'pointerdown',
      event => {
        outsidePointer = this.modal && this.#isOutsidePointer(event) ? event.pointerId : undefined;
      },
      options
    );
    this.ownerDocument.addEventListener(
      'pointerup',
      event => {
        if (outsidePointer !== event.pointerId) return;
        outsidePointer = undefined;
        if (this.modal && this.#isStandaloneManualOpen() && !hasOpenPopover(this) && this.#isOutsidePointer(event)) {
          this.hidePopover();
        }
      },
      options
    );
  };

  #isOutsidePointer(event: PointerEvent) {
    const path = event.composedPath();
    if (path.includes(this)) return false;
    if (!clickOutsideElementBounds(event, this) || path.some(target => this.#isInvoker(target))) return false;

    const root = this.getRootNode();
    if (root instanceof ShadowRoot && !path.includes(root)) {
      // Document listeners cannot see invokers hidden by a closed shadow boundary.
      for (
        let hit = root.elementFromPoint(event.clientX, event.clientY);
        hit?.getRootNode() === root;
        hit = hit.parentElement
      ) {
        if (hit === this || this.#isInvoker(hit)) return false;
      }
    }
    return true;
  }

  #isInvoker(target: EventTarget) {
    return (
      ('popoverTargetElement' in target && target.popoverTargetElement === this) ||
      ('commandForElement' in target && target.commandForElement === this)
    );
  }

  render() {
    return html`
      <div internal-host>
        <slot name="header"></slot>
        ${this.closable ? html`<nve-icon-button part="icon-button" exportparts="icon:icon-button-icon" @click=${this.hidePopover} icon-name="cancel" container="flat" size="sm" .ariaLabel=${this.i18n.close}></nve-icon-button>` : ''}
        <slot></slot>
        <slot name="footer"></slot>
      </div>
      ${this.arrow ? html`<div class="arrow"></div>` : ''}
    `;
  }
}
