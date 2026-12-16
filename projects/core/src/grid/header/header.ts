// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement } from 'lit';

import { debounce, LogService, audit } from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { GlobalStateService } from '@nvidia-elements/foundations/internal/state';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { GridCell } from '../cell/cell.js';
import { GridColumn, getGridHeaderColumns, measureFixedColumnPositions } from '../column/column.js';
import type { Grid } from '../grid.js';
import { GridRow } from '../row/row.js';
import styles from './header.css?inline';

/**
 * @element nve-grid-header
 * @description Contains the column headers of a grid, managing column widths and providing structural context for the data rows below.
 * @documentation https://nvidia.github.io/elements/docs/elements/data-grid/
 * @since 0.11.0
 * @entrypoint \@nvidia-elements/core/grid
 * @slot - default slot for `nve-grid-column`
 * @cssprop --background
 * @cssprop --border-bottom
 * @cssprop --padding
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/grid/
 */
@audit()
export class GridHeader extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-grid-header',
    version: '0.0.0',
    children: [GridColumn.metadata.tag]
  };

  /** @private */
  declare _internals: ElementInternals;

  /** @private */
  get columns(): GridColumn[] {
    return getGridHeaderColumns(this);
  }

  get #grid() {
    return this.parentElement as Grid;
  }

  render() {
    return html`
      <div internal-host>
        <slot @slotchange=${this.#onSlotChange}></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'row';
    this.addEventListener('nve-grid-column-resize', this.#onColumnResize);
    this.#resizeObserver ??= new ResizeObserver(debounce(() => this.#computeColumnWidths(), 100));
    this.#resizeObserver.observe(this);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('nve-grid-column-resize', this.#onColumnResize);
    this.#resizeObserver?.disconnect();
  }

  #onColumnResize = () => {
    void this.#computeColumnWidths();
  };

  #onSlotChange = () => {
    const assigned = new Set(this.columns);
    for (const column of this.querySelectorAll<GridColumn>(':scope > nve-grid-column[aria-colindex]')) {
      if (!assigned.has(column)) column.removeAttribute('aria-colindex');
    }
    void this.#computeColumnWidths();
  };

  #resizeObserver?: ResizeObserver;

  async firstUpdated(props: PropertyValues<this>) {
    super.firstUpdated(props);
    await this.updateComplete;
    this.#validateColumns();
  }

  async #computeColumnWidths() {
    await this.updateComplete;
    if (!this.isConnected || !this.parentElement) return;
    this.columns.forEach((c, i) => (c.ariaColIndex = `${i + 1}`));
    this.#grid.style.setProperty('--grid-auto-flow', 'initial');
    this.#grid.style.setProperty('--grid-template-column', this.columns.map((_, i) => `var(--c${i})`).join(' '));

    // compute initial column width
    this.columns.forEach((c, i) => this.#grid.style.setProperty(`--c${i}`, c.width ? c.width : `1fr`));

    // compute column width based on content
    await this.updateComplete;
    if (!this.isConnected || !this.parentElement) return;
    const columns = this.columns;
    const grid = this.#grid;
    const widths = columns.map(c => c.width || `minmax(auto, ${c.getBoundingClientRect().width}px)`);
    widths.forEach((width, index) => grid.style.setProperty(`--c${index}`, width));

    const layout = columns[0]?.assignedSlot?.parentElement ?? this;
    const positions = measureFixedColumnPositions(columns, layout, grid);
    columns.forEach(column => column.refreshLayout(positions?.get(column)));
  }

  #validateColumns() {
    if (GlobalStateService.state.env !== 'production') {
      const cells = this.#grid.querySelector(GridRow.metadata.tag)?.querySelectorAll(GridCell.metadata.tag);
      if (this.columns && cells && this.columns.length !== cells.length) {
        LogService.error(`grid-column (${this.columns.length}) and grid-cell (${cells.length}) count mismatch`);
      }
    }
  }
}
