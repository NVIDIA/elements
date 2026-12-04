// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ViewportTarget } from '../internal/viewport.types.js';
import { isDetailReceiver, prepareDetail, refreshDetailset, type DetailsetDetailLevel } from './detailset-context.js';
import { DetailsetGeometryController } from './detailset-geometry.controller.js';
import { chooseDetailsetDetail, parseDetailsetThresholds } from './detailset-policy.js';
import styles from './detailset.css?inline';

type Branch = 'default' | 'reduced' | 'overview';

/**
 * @element nve-viewport-detailset
 * @description Displays viewport content at different levels of detail as users zoom. Size and position it with CSS; it follows the nearest viewport ancestor in the same DOM tree.
 * @documentation https://nvidia.github.io/elements/docs/viewport/detailset/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/viewport/detailset
 * @stable false
 * @slot - Full representation. Existing nodes stay mounted and keep their parents and state.
 * @slot reduced - Authored reduced representation. Missing content falls back to the full representation.
 * @slot overview - Authored coarse geometry. Missing content falls back to reduced, then full content.
 * @cssprop --background - Detailset surface background.
 * @cssprop --border - Surface border drawn inside the authored box without consuming content space.
 * @cssprop --border-radius - Surface and clipping radius.
 * @cssprop --box-shadow - Surface shadow outside logical bounds.
 */
export class ViewportDetailset extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = { tag: 'nve-viewport-detailset', version: '0.0.0' };

  /** Two increasing positive camera-scale boundaries, overview to reduced and reduced to full. Invalid values use 0.25 and 0.5. Boundaries are inclusive of the more detailed level. */
  @property({ type: String }) thresholds = '0.25 0.5';

  /** Optional surface treatment. Full removes the radius and shadow; flat also makes the background transparent. Neither changes geometry. */
  @property({ type: String, reflect: true }) container?: 'inset' | 'full' | 'flat';

  #thresholds = parseDetailsetThresholds(this.thresholds);
  #detailLevel: DetailsetDetailLevel = 'overview';
  #branch: Branch = 'default';
  #eligible = false;
  #nativeSkipped = false;
  // Interaction pinning preserves committed content even when an update is already scheduled.
  #renderedDetailLevel: DetailsetDetailLevel = 'overview';
  #available = new Set<string>();
  #publish = true;
  #parent: HTMLElement | null = null;
  #source?: ViewportTarget;
  #viewportSlot: HTMLSlotElement | null = null;
  readonly #geometry = new DetailsetGeometryController(this, () => this.#refresh());
  #pointers = new Set<number>();
  #popovers = new Set<HTMLElement>();

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('focusin', this.#refresh);
    this.addEventListener('focusout', this.#refresh);
    this.addEventListener('pointerdown', this.#pointerStarted);
    this.addEventListener('toggle', this.#popoverChanged, true);
    this.addEventListener('beforetoggle', this.#popoverChanged, true);
    this.#associate();
    this.#slotsChanged();
  }

  override disconnectedCallback(): void {
    this.#disconnectAssociation();
    this.removeEventListener('focusin', this.#refresh);
    this.removeEventListener('focusout', this.#refresh);
    this.removeEventListener('pointerdown', this.#pointerStarted);
    this.removeEventListener('toggle', this.#popoverChanged, true);
    this.removeEventListener('beforetoggle', this.#popoverChanged, true);
    this.#releasePointers();
    this.#popovers.clear();
    this.#eligible = false;
    this.#nativeSkipped = false;
    this.#publish = false;
    super.disconnectedCallback();
  }

  #disconnectAssociation(): void {
    this.#bindContext(null, null);
    this.#source = undefined;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('thresholds')) {
      this.#thresholds = parseDetailsetThresholds(this.thresholds);
      this.#derive();
    }
  }

  protected override updated(): void {
    this.#renderedDetailLevel = this.#detailLevel;
    if (!this.isConnected || !this.#publish) return;
    this.#publish = false;
    const current = Array.from(this.children);
    const notifications: (() => void)[] = [];
    for (const element of current) {
      if (!isDetailReceiver(element)) continue;
      const branch = element.slot || 'default';
      const notify = element[prepareDetail]({
        detailLevel: this.#detailLevel,
        eligible: this.#eligible && branch === this.#branch
      });
      if (notify) notifications.push(notify);
    }
    // Commit every observer's getters before notifying any application owner.
    for (const notify of notifications) notify();
  }

  #bindContext(parent: HTMLElement | null, slot: HTMLSlotElement | null): void {
    if (parent !== this.#parent) {
      this.#parent?.removeEventListener('viewportready', this.#associate);
      this.#parent = parent;
      parent?.addEventListener('viewportready', this.#associate);
    }
    if (slot !== this.#viewportSlot) {
      this.#viewportSlot?.removeEventListener('slotchange', this.#associate);
      this.#viewportSlot = slot;
      slot?.addEventListener('slotchange', this.#associate);
    }
  }

  #associate = (): void => {
    const { parent, slot } = findViewportContext(this);
    this.#bindContext(parent, slot);
    const source = isViewport(parent) && (!slot || !slot.name) ? parent : undefined;
    if (source === this.#source) return;
    this.#source = source;
    if (source) this.#geometry.connect(source);
    else {
      this.#geometry.disconnect();
      if (this.#present(this.#detailLevel, false)) this.requestUpdate();
    }
  };

  #derive(): boolean {
    if (!this.#source) return false;
    const relevant = this.#geometry.relevant();
    const level = relevant ? chooseDetailsetDetail(this.#geometry.scale, this.#thresholds) : this.#detailLevel;
    return this.#present(level, relevant && !this.#nativeSkipped);
  }

  #present = (level: DetailsetDetailLevel, eligible: boolean): boolean => {
    const pinned = this.#interactionPinned;
    const detail = pinned ? this.#renderedDetailLevel : level;
    const branch = this.#chooseBranch(detail, pinned);
    if (detail === this.#detailLevel && branch === this.#branch && eligible === this.#eligible) return false;
    this.#detailLevel = detail;
    this.#branch = branch;
    this.#eligible = eligible;
    this.#publish = true;
    return true;
  };

  get #renderedBranch(): Branch {
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('.branch:not([inert]) slot')?.name;
    return slot === 'overview' || slot === 'reduced' ? slot : 'default';
  }

  #chooseBranch(detail: DetailsetDetailLevel, pinned: boolean): Branch {
    if (pinned) {
      const current = this.#renderedBranch;
      if (this.#available.has(current === 'default' ? '' : current)) return current;
    }
    if (detail === 'overview' && this.#available.has('overview')) return 'overview';
    if (detail !== 'full' && this.#available.has('reduced')) return 'reduced';
    return 'default';
  }

  /** @internal */
  [refreshDetailset](): void {
    this.#contentChanged();
  }

  #contentChanged = (): void => {
    this.#publish = true;
    this.#derive();
    this.requestUpdate();
  };

  #slotsChanged = (): void => {
    this.#available = new Set(
      Array.from(this.children)
        .filter(element => !(element instanceof HTMLTemplateElement))
        .map(element => element.slot)
    );
    this.#contentChanged();
  };

  #refresh = (): void => {
    if (this.isConnected && this.#derive()) this.requestUpdate();
  };

  get #interactionPinned(): boolean {
    for (const popover of this.#popovers)
      if (!this.contains(popover) || !popover.matches(':popover-open')) this.#popovers.delete(popover);
    return this.#pointers.size > 0 || this.#popovers.size > 0 || this.matches(':focus-within');
  }

  #pointerStarted = (event: PointerEvent): void => {
    if (!this.#pointers.size) {
      this.ownerDocument.defaultView?.addEventListener('pointerup', this.#pointerEnded, true);
      this.ownerDocument.defaultView?.addEventListener('pointercancel', this.#pointerEnded, true);
      this.ownerDocument.defaultView?.addEventListener('blur', this.#releasePointers);
    }
    this.#pointers.add(event.pointerId);
    this.#refresh();
  };

  #pointerEnded = (event: PointerEvent): void => {
    this.#pointers.delete(event.pointerId);
    if (!this.#pointers.size) this.#releasePointers();
  };

  #releasePointers = (): void => {
    this.#pointers.clear();
    this.ownerDocument.defaultView?.removeEventListener('pointerup', this.#pointerEnded, true);
    this.ownerDocument.defaultView?.removeEventListener('pointercancel', this.#pointerEnded, true);
    this.ownerDocument.defaultView?.removeEventListener('blur', this.#releasePointers);
    this.#refresh();
  };

  #popoverChanged = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.hasAttribute('popover')) return;
    if ('newState' in event && event.newState === 'open') this.#popovers.add(target);
    else this.#popovers.delete(target);
    // beforetoggle precedes the native open state; derive after that state commits.
    if (event.type === 'toggle') this.#refresh();
  };

  #skipChanged = (event: Event): void => {
    if (!('skipped' in event) || typeof event.skipped !== 'boolean' || this.#nativeSkipped === event.skipped) return;
    this.#nativeSkipped = event.skipped;
    this.#refresh();
  };

  render() {
    return html`
      <div internal-host class="detailset">
      <div class="surface" aria-hidden="true"></div>
      <div class="frame" @contentvisibilityautostatechange=${this.#skipChanged}>
        <div class="branch" ?inert=${this.#branch !== 'default'} aria-hidden=${this.#branch !== 'default' ? 'true' : 'false'}>
          <slot @slotchange=${this.#slotsChanged}></slot>
        </div>
        <div class="branch" ?inert=${this.#branch !== 'reduced'} aria-hidden=${this.#branch !== 'reduced' ? 'true' : 'false'}>
          <slot name="reduced" @slotchange=${this.#slotsChanged}></slot>
        </div>
        <div class="branch" ?inert=${this.#branch !== 'overview'} aria-hidden=${this.#branch !== 'overview' ? 'true' : 'false'}>
          <slot name="overview" @slotchange=${this.#slotsChanged}></slot>
        </div>
      </div>
      <div class="outline" aria-hidden="true"></div>
      </div>`;
  }
}

function isViewport(element: HTMLElement | null): element is ViewportTarget {
  return (
    element?.localName === 'nve-viewport' &&
    'getTransform' in element &&
    typeof element.getTransform === 'function' &&
    'hasUpdated' in element &&
    element.hasUpdated === true
  );
}

function findViewportContext(element: Element): { parent: HTMLElement | null; slot: HTMLSlotElement | null } {
  let child = element;
  let parent = child.parentElement;
  while (parent && parent.localName !== 'nve-viewport') {
    child = parent;
    parent = parent.parentElement;
  }
  // Observe projection changes on the viewport's direct child without following slots for discovery.
  return { parent, slot: parent ? child.assignedSlot : null };
}
