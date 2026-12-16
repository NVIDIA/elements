// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';

import { useStyles } from '../internal/styles/index.js';
import { DraggableListController, type DraggableListControllerConfig } from './draggable-list.controller.js';
import styles from './draggable-list.css?inline';

const dropzoneSelector = '[nve-draggable~="dropzone"]';

/**
 * @element nve-draggable-list
 * @description Reorder items and transfer them between lists with native dragging, keyboard controls, or click and tap placement. The application owns item order and decides how to apply each drop request.
 * @documentation https://nvidia.github.io/elements/docs/foundations/draggable-list/
 * @since 0.0.0
 * @entrypoint \@nvidia-elements/foundations/draggable-list
 * @slot - Draggable items and optional `nve-draggable="dropzone"` append targets. Set this attribute on the list to accept drops on its background. Give empty lists a visible drop area and make append targets focusable for keyboard placement.
 * To pick up with the keyboard, focus an item or a labeled `nve-draggable="handle"` control and press Enter or Space. Use the arrow keys, Home, or End to choose a position, then press Enter or Space again to request a drop. Press Escape to cancel or Tab to reach another list. Click or tap a destination to place the item. Applications handle other touch gestures.
 * A handle limits pickup to that control. Explicit `draggable="false"` prevents pickup. The wrapper adds no role or tab stops. Scripts, styles, templates, hidden and inert items cannot receive drops.
 * @event draggable-start - Pickup intent with immutable DraggableSourceDetail: source, sourceContainer, sourceIndex, and interaction. Indices refer to rendered items, excluding dropzones; sourceIndex snapshots pickup order. Events bubble across shadow boundaries.
 * Set `dragPickedUp` in Foundations i18n to translate the pickup announcement. The message accepts `{label}`.
 * @event draggable-drag - Native drag movement with DraggableSourceDetail. The source container emits this event.
 * @event draggable-enter - A proposed target or placement changed, with DraggableDropDetail. The destination container emits this event.
 * Set `dragPosition` in Foundations i18n to translate the position announcement. The message accepts `{label}`, `{position}`, and `{count}`.
 * @event draggable-over - Native movement over a valid destination, with DraggableDropDetail.
 * @event draggable-leave - The proposed placement cleared, with its previous DraggableDropDetail.
 * @event draggable-drop - Reorder request with immutable DraggableDropDetail: source, target, sourceContainer, targetContainer, sourceIndex, targetIndex, placement (before, after, append), and interaction (pointer or keyboard). targetIndex is the destination insertion index after removing source. A drop on the list background reports append with the list as both target and targetContainer. The destination emits this event without moving DOM. Match column data and cells in your handler; map virtual elements to logical data yourself. A no-op emits no request.
 * With virtual lists, only rendered items can move. The application handles offscreen movement.
 * @event draggable-end - The source container reports DraggableEndDetail with dropped indicating that a request fired, not application acceptance. Cancellation and cleanup emit dropped: false.
 * Set `dragDropped` and `dragCanceled` in Foundations i18n to translate the outcome announcements. Both messages accept `{label}`.
 * @cssprop --gap - Space between list items.
 * @stable false
 */
export class DraggableList extends LitElement {
  static styles = useStyles([styles]);
  static readonly metadata = { tag: 'nve-draggable-list', version: '0.0.0' };

  /** Movement axis for keyboard navigation and pointer midpoint placement. Layout remains consumer-owned. Horizontal movement follows text direction. */
  @property({ type: String, reflect: true }) orientation: 'vertical' | 'horizontal' = 'vertical';

  /** Disable pickup and drops, and cancel an unfinished interaction. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  @state() private announcement = '';

  #controller: DraggableListController = DraggableList.#createController(this);

  static #createController(host: DraggableList) {
    const config: DraggableListControllerConfig = {
      get items() {
        return host.#children.filter(item => !item.matches(dropzoneSelector));
      },
      get dropZones() {
        return [...host.#children, host].filter(item => item.matches(dropzoneSelector));
      },
      get orientation() {
        return host.orientation;
      },
      get disabled() {
        return host.disabled;
      },
      accepts: (_source, container) => container.localName === DraggableList.metadata.tag,
      announce: message => {
        host.announcement = message;
      }
    };
    return new DraggableListController(host, () => config);
  }

  get #children() {
    return Array.from(this.children).filter(
      (item): item is HTMLElement => item instanceof HTMLElement && !item.matches('script,style,template')
    );
  }

  render() {
    return html`<div internal-host><slot @slotchange=${() => this.requestUpdate()}></slot></div
      ><span class="announcement" role="status" aria-live="polite" aria-atomic="true">${this.announcement}</span>`;
  }

  /** Cancel pickup without requesting a reorder. */
  cancel(): void {
    this.#controller.cancel();
  }
}
