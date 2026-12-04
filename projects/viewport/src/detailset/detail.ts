// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';

import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import type { DetailLevel, ViewportDetailSet } from './detailset.js';

import styles from './detail.css?inline';

interface DetailState {
  readonly detailLevel: DetailLevel;
  readonly eligible: boolean;
}

/**
 * @element nve-viewport-detail
 * @description Reports the detail level and eligibility of its content. Use it directly inside a detailset to adapt application rendering and optional visual work.
 * @documentation https://nvidia.github.io/elements/docs/viewport/detailset/
 * @since 1.3.0
 * @entrypoint \@nvidia-elements/viewport/detailset
 * @stable false
 * @slot - Application-owned content. The host adds no layout box or implicit sizing.
 * @event detail-level-change - Dispatched after the requested detail level changes. Read detailLevel and eligible for the updated state.
 * @event eligibility-change - Dispatched when content eligibility is first reported or changes. Read eligible to start or pause optional visual work.
 */
export class ViewportDetail extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = {
    tag: 'nve-viewport-detail',
    version: '0.0.0',
    parents: ['nve-viewport-detailset']
  };

  #detailLevel: DetailLevel = 'overview';
  #notifiedDetailLevel: DetailLevel = 'overview';
  #eligible?: boolean;
  #notifiedEligibility?: boolean;

  /** Requested detail level while eligible, otherwise the last requested level. Defaults to overview and retains its value while ineligible or disconnected. */
  get detailLevel(): DetailLevel {
    return this.#detailLevel;
  }

  /** Whether its content currently requests visual rendering. False before native intersection delivery, outside view, in unselected representations, while natively skipped, or while disconnected. Native intersection includes edge and zero-area contact; give the detailset nonzero dimensions. Attach listeners, then read both getters once to synchronize new or replacement renderers. */
  get eligible(): boolean {
    return this.#eligible ?? false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const parent = this.parentElement;
    if (isViewportDetailSet(parent)) {
      parent.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    const wasEligible = this.#eligible === true || this.#notifiedEligibility === true;
    this.#eligible = undefined;
    this.#notifiedEligibility = undefined;
    if (!wasEligible) return;

    this.dispatchEvent(new Event('eligibility-change', { bubbles: true, composed: true }));
  }

  protected override updated(): void {
    if (!this.isConnected || this.#eligible === undefined) return;

    const detailLevel = this.#detailLevel;
    const isEligible = this.#eligible;
    if (isEligible && detailLevel !== this.#notifiedDetailLevel) {
      this.#notifiedDetailLevel = detailLevel;
      this.dispatchEvent(new Event('detail-level-change', { bubbles: true, composed: true }));
    }
    if (!this.isConnected || this.#detailLevel !== detailLevel || this.#eligible !== isEligible) return;

    if (isEligible !== this.#notifiedEligibility) {
      this.#notifiedEligibility = isEligible;
      this.dispatchEvent(new Event('eligibility-change', { bubbles: true, composed: true }));
    }
  }

  /** @internal */
  _setState(state: DetailState): void {
    const previousLevel = this.detailLevel;
    const previousEligibility = this.eligible;
    const isInitialState = this.#eligible === undefined;

    if (state.eligible) {
      this.#detailLevel = state.detailLevel;
    }
    this.#eligible = state.eligible;

    this.requestUpdate('detailLevel', previousLevel);
    this.requestUpdate('eligible', previousEligibility);
    if (isInitialState) {
      this.requestUpdate();
    }
  }

  render() {
    return html`<slot></slot>`;
  }
}

function isViewportDetailSet(element: Element | null): element is ViewportDetailSet {
  return (
    element?.localName === 'nve-viewport-detailset' &&
    'requestUpdate' in element &&
    typeof element.requestUpdate === 'function'
  );
}
