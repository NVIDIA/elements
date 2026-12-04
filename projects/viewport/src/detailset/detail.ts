// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import {
  prepareDetail,
  requestDetailsetUpdate,
  type DetailState,
  type DetailsetDetailLevel
} from './detailset-context.js';
import styles from './detail.css?inline';

/**
 * @element nve-viewport-detail
 * @description Reports the detail level and presentation eligibility of its content. Use it directly inside a detailset to adapt application rendering and optional activity.
 * @documentation https://nvidia.github.io/elements/docs/viewport/detailset/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/viewport/detailset
 * @stable false
 * @slot - Application-owned content. The host adds no layout box or implicit sizing.
 * @event detail-level-change - Plain notification after the requested detail level changes. Both getters update before either notification. Bubbles across shadow boundaries.
 * @event eligibility-change - Plain notification after eligibility changes or its initial observation. Eligibility is rendering demand, not execution status. Bubbles across shadow boundaries.
 */
export class ViewportDetail extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = {
    tag: 'nve-viewport-detail',
    version: '0.0.0',
    parents: ['nve-viewport-detailset']
  };

  #detailLevel: DetailsetDetailLevel = 'overview';
  #eligible = false;
  #observed = false;

  /** Requested detail while eligible, otherwise the last requested level. Defaults to overview and retains its value while ineligible or disconnected. */
  get detailLevel(): DetailsetDetailLevel {
    return this.#detailLevel;
  }

  /** Whether its chosen branch currently requests visual rendering. False before native intersection delivery, outside view, in unchosen branches, while natively skipped, or while disconnected. Native intersection includes edge and zero-area contact; give the detailset nonzero dimensions. Attach listeners, then read both getters once to synchronize new or replacement renderers. */
  get eligible(): boolean {
    return this.#eligible;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    requestDetailsetUpdate(this.parentElement);
  }

  override disconnectedCallback(): void {
    const notify = this.#prepare(null, false, { observe: false });
    super.disconnectedCallback();
    notify?.();
  }

  /** @internal */
  [prepareDetail](state: DetailState): (() => void) | undefined {
    return this.#prepare(state.detailLevel, state.eligible);
  }

  #prepare(
    level: DetailsetDetailLevel | null,
    eligible: boolean,
    options: { observe?: boolean } = {}
  ): (() => void) | undefined {
    const nextLevel = eligible && level !== null ? level : this.#detailLevel;
    const detailChanged = nextLevel !== this.#detailLevel;
    const eligibilityChanged = eligible !== this.#eligible || (!this.#observed && options.observe !== false);
    this.#detailLevel = nextLevel;
    this.#eligible = eligible;
    this.#observed = options.observe !== false;
    if (!detailChanged && !eligibilityChanged) return undefined;
    this.requestUpdate();
    return () => {
      if (!this.#matches(nextLevel, eligible)) return;
      if (detailChanged) this.dispatchEvent(new Event('detail-level-change', { bubbles: true, composed: true }));
      if (eligibilityChanged && this.#matches(nextLevel, eligible))
        this.dispatchEvent(new Event('eligibility-change', { bubbles: true, composed: true }));
    };
  }

  #matches(detailLevel: DetailsetDetailLevel, eligible: boolean): boolean {
    return this.#detailLevel === detailLevel && this.#eligible === eligible;
  }

  render() {
    return html`<slot></slot>`;
  }
}
