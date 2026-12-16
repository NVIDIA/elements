// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { appendRootNodeStyle } from '@nvidia-elements/core/internal';
import { DraggableListController, type DraggableDropDetail } from '@nvidia-elements/foundations/draggable-list';

import { runGridDropUpdate } from '../draggable-transition.js';
import type { Grid } from '../grid.js';
import styles from './rows.global.css?inline';

/** Configures row movement within a grid and between grids. */
export class DraggableGridRowController extends DraggableListController {
  constructor(host: Grid) {
    super(host, () => ({
      get items() {
        return host.querySelectorAll<HTMLElement>(':scope > nve-grid-row, :scope > nve-virtual-list > nve-grid-row');
      },
      get dropZones() {
        return host.querySelectorAll<HTMLElement>(':scope > nve-grid-placeholder');
      },
      disabled: !host.draggableRows,
      orientation: 'vertical',
      handlesOnly: true,
      accepts: (source, container) => source.localName === 'nve-grid-row' && container.localName === 'nve-grid',
      announce: message => {
        host._announcement = message;
      }
    }));
  }

  override hostConnected() {
    super.hostConnected();
    appendRootNodeStyle(this.host, styles);
  }

  protected override runDropUpdate(detail: DraggableDropDetail, update: () => void) {
    runGridDropUpdate(detail, 'nve-grid-row-reorder', update);
  }
}
