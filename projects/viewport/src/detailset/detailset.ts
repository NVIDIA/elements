// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { getAvailableSlots } from './detailset-content.utils.js';
import { getDetailLevel, getThresholds } from './detailset-level.utils.js';
import { DetailSetViewportController } from './detailset-viewport.controller.js';

import type { PropertyValues } from 'lit';

import type { ViewportDetail } from './detail.js';
import type { DetailSlot } from './detailset-content.utils.js';

import styles from './detailset.css?inline';

/**
 * - `overview` - Simplified content for distant viewing.
 * - `reduced` - Intermediate content with selected information.
 * - `full` - Complete content for close viewing.
 */
export type DetailLevel = 'overview' | 'reduced' | 'full';

/**
 * @element nve-viewport-detailset
 * @description Adapts viewport content to different levels of detail as users zoom. Provide slotted alternatives or render the requested detail with application logic.
 * @documentation https://nvidia.github.io/elements/docs/viewport/detailset/
 * @since 1.3.0
 * @entrypoint \@nvidia-elements/viewport/detailset
 * @stable false
 * @slot - Primary content, used at full detail and when a lower-detail alternative is absent. Application-rendered content can adapt to every requested detail level. Existing nodes stay mounted and keep their parents and state.
 * @slot reduced - Optional reduced representation. Missing content falls back to primary content.
 * @slot overview - Optional overview representation. Missing content falls back to reduced, then primary content.
 * @cssprop --background
 * @cssprop --border
 * @cssprop --border-radius
 * @cssprop --box-shadow
 */
export class ViewportDetailSet extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = { tag: 'nve-viewport-detailset', version: '0.0.0' };

  /** Camera scale at which overview detail changes to reduced detail. Must be finite, positive, and less than reducedThreshold; invalid pairs use the defaults. */
  @property({ attribute: 'overview-threshold', type: Number, useDefault: true }) overviewThreshold = 0.25;

  /** Camera scale at which reduced detail changes to full detail. Must be finite and greater than overviewThreshold; invalid pairs use the defaults. */
  @property({ attribute: 'reduced-threshold', type: Number, useDefault: true }) reducedThreshold = 0.5;

  /** Optional surface treatment. Full removes the radius and shadow; flat also makes the background transparent. Neither changes geometry. */
  @property({ type: String, reflect: true }) container?: 'inset' | 'full' | 'flat';

  @state() private detailLevel: DetailLevel = 'overview';

  @state() private selectedSlot: DetailSlot = '';

  @state() private eligible = false;

  #thresholds = getThresholds(this.overviewThreshold, this.reducedThreshold);
  #isContentRenderingSkipped = false;
  #availableSlots = new Set<DetailSlot>();
  readonly #viewportController = new DetailSetViewportController(this, {
    viewportChanged: () => this.#updatePresentationState()
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.#isContentRenderingSkipped = false;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('overviewThreshold') || changed.has('reducedThreshold')) {
      this.#thresholds = getThresholds(this.overviewThreshold, this.reducedThreshold);
    }

    if (!this.isConnected) return;

    this.#availableSlots = getAvailableSlots(this.children);
    this.#updatePresentationState();
  }

  protected override updated(): void {
    if (!this.isConnected) return;

    const details = Array.from(this.children).filter(isViewportDetail);
    for (const detail of details) {
      detail._setState({
        detailLevel: this.detailLevel,
        eligible: this.eligible && detail.slot === this.selectedSlot
      });
    }
  }

  #updatePresentationState(): void {
    if (!this.isConnected) return;

    const isViewportEligible = this.#viewportController.isEligible();
    if (isViewportEligible) {
      this.detailLevel = getDetailLevel(this.#viewportController.scale, this.#thresholds);
    }

    this.selectedSlot = this.#getRequestedSlot(this.detailLevel);
    this.eligible = isViewportEligible && !this.#isContentRenderingSkipped;
  }

  #getRequestedSlot(detailLevel: DetailLevel): DetailSlot {
    if (!this.#viewportController.isAssociated() && this.#availableSlots.has(this.selectedSlot)) {
      return this.selectedSlot;
    }

    if (detailLevel === 'overview' && this.#availableSlots.has('overview')) return 'overview';
    if (detailLevel !== 'full' && this.#availableSlots.has('reduced')) return 'reduced';
    return '';
  }

  #slotsChanged = (): void => {
    this.requestUpdate();
  };

  #contentVisibilityChanged = (event: Event): void => {
    if (event.target !== event.currentTarget) return;
    if (
      !('skipped' in event) ||
      typeof event.skipped !== 'boolean' ||
      this.#isContentRenderingSkipped === event.skipped
    )
      return;

    this.#isContentRenderingSkipped = event.skipped;
    this.requestUpdate();
  };

  render() {
    return html`
      <div internal-host>
        <div class="frame" @contentvisibilityautostatechange=${this.#contentVisibilityChanged}>
          <div class="representation" ?inert=${this.selectedSlot !== ''}>
            <slot @slotchange=${this.#slotsChanged}></slot>
          </div>
          <div class="representation" ?inert=${this.selectedSlot !== 'reduced'}>
            <slot name="reduced" @slotchange=${this.#slotsChanged}></slot>
          </div>
          <div class="representation" ?inert=${this.selectedSlot !== 'overview'}>
            <slot name="overview" @slotchange=${this.#slotsChanged}></slot>
          </div>
        </div>
      </div>
    `;
  }
}

function isViewportDetail(element: Element): element is ViewportDetail {
  return (
    element.localName === 'nve-viewport-detail' && '_setState' in element && typeof element._setState === 'function'
  );
}
