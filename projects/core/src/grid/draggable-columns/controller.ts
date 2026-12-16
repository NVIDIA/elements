// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { appendRootNodeStyle } from '@nvidia-elements/core/internal';
import { DraggableListController, type DraggableDropDetail } from '@nvidia-elements/foundations/draggable-list';

import { getGridHeaderColumns } from '../column/column.js';
import { runGridDropUpdate } from '../draggable-transition.js';
import type { Grid } from '../grid.js';
import styles from './columns.global.css?inline';

/** Configures column reordering within the current grid. */
export class DraggableGridColumnController extends DraggableListController {
  constructor(host: Grid) {
    super(host, () => ({
      get items() {
        return Array.from(host.querySelectorAll<HTMLElement>(':scope > nve-grid-header')).flatMap(getGridHeaderColumns);
      },
      disabled: !host.draggableColumns,
      orientation: 'horizontal',
      handlesOnly: true,
      accepts: (source, container) => source.localName === 'nve-grid-column' && container === host,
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
    runGridDropUpdate(detail, 'nve-grid-column-reorder', update);
  }
}
