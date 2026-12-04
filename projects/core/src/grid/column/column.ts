// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Grid } from '@nvidia-elements/core/grid';
import styles from './column.css?inline';

const defaultSlotColumn = 'nve-grid-column:is(:not([slot]), [slot=""])';

export function getGridHeaderColumns(header: HTMLElement): GridColumn[] {
  const slot = header.shadowRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
  if (!slot) return Array.from(header.querySelectorAll<GridColumn>(`:scope > ${defaultSlotColumn}`));
  return slot
    .assignedElements({ flatten: true })
    .filter((element): element is GridColumn => element.localName === GridColumn.metadata.tag);
}

function columnAndCellSelector(grid: HTMLElement, index: string): string {
  return `[id='${grid.id}'] nve-grid-column:nth-child(${index} of :where(${defaultSlotColumn})),
          [id='${grid.id}'] nve-grid-cell:nth-of-type(${index})`;
}

interface FixedColumnPosition {
  readonly side: 'left' | 'right';
  readonly offset: number;
  readonly hasFixedNeighbor: boolean;
}

export function measureFixedColumnPositions(columns: readonly GridColumn[], layout: HTMLElement, grid: HTMLElement) {
  if (!columns.some(column => column.position === 'fixed')) return;

  const { direction, paddingLeft, paddingRight } = getComputedStyle(layout);
  const physicalColumns = direction === 'rtl' ? [...columns].reverse() : columns;
  const tracks = physicalColumns.map(column => ({ column, width: column.getBoundingClientRect().width }));
  const gridMidpoint = grid.getBoundingClientRect().width / 2;
  let right = tracks.reduce((total, track) => total + track.width, 0);
  // Track widths stay stable when sticky positioning shifts a column during scrolling.
  let left =
    direction === 'rtl'
      ? layout.getBoundingClientRect().width - parseFloat(paddingRight) - right
      : parseFloat(paddingLeft);
  const positions = new Map<GridColumn, FixedColumnPosition>();

  for (const [index, { column, width }] of tracks.entries()) {
    right -= width;
    if (column.position === 'fixed') {
      const side = left < gridMidpoint ? 'left' : 'right';
      positions.set(column, {
        side,
        offset: side === 'left' ? left : right,
        hasFixedNeighbor: physicalColumns[index + (side === 'left' ? 1 : -1)]?.position === 'fixed'
      });
    }
    left += width;
  }
  return positions;
}

/**
 * @element nve-grid-column
 * @description Defines a column header within a grid, specifying the column's label, width, and alignment for all cells beneath it.
 * @documentation https://nvidia.github.io/elements/docs/elements/data-grid/
 * @since 0.11.0
 * @entrypoint \@nvidia-elements/core/grid
 * @slot - Column heading text or controls.
 * @slot actions - slot for column actions
 * @cssprop --color
 * @cssprop --padding
 * @cssprop --font-weight
 * @cssprop --font-size
 * @cssprop --height
 * @cssprop --min-width
 * @cssprop --justify-content
 * @cssprop --border-left
 * @cssprop --border-right
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/grid/
 */
export class GridColumn extends LitElement {
  /**
   * Only set a fixed px width when you know the grid width. Most cases this should remain unset.
   * If the total width of all columns is less than the grid width then the last column fills the remaining space.
   * By default column widths are evenly divided unless width is explicitly provided.
   */
  @property({ type: String, reflect: true }) width: string;

  /**
   * Set the `position` property or attribute to `fixed` or `sticky` to make the column fixed or sticky.
   * Fixed columns do not scroll horizontally with the grid. Sticky columns scroll horizontally with the grid
   * until the column reaches the edge of the grid.
   */
  @property({ type: String, reflect: true }) position: 'fixed' | 'sticky' | '';

  /**
   * Control the content alignment within a given column.
   */
  @property({ type: String, reflect: true, attribute: 'column-align' }) columnAlign: 'start' | 'center' | 'end';

  /**
   * @private
   */
  @property({ type: String, reflect: true, attribute: 'aria-colindex' }) ariaColIndex: string; // eslint-disable-line local/reserved-property-names

  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-grid-column',
    version: '0.0.0'
  };

  /** @private */
  declare _internals: ElementInternals;

  get #grid() {
    return this.parentElement!.parentElement as Grid;
  }

  render() {
    return html`
      <div internal-host focusable="active">
        <slot></slot>
        <slot name="actions"></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'columnheader';
    this.addEventListener('sort', this.#onSort);
    const root = this.getRootNode();
    if (root instanceof Document || root instanceof ShadowRoot) this.#styleRoot = root;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('sort', this.#onSort);
    if (this.#styleRoot) {
      this.#styleRoot.adoptedStyleSheets = this.#styleRoot.adoptedStyleSheets.filter(
        sheet => sheet !== this.#positionStylesheet && sheet !== this.#alignmentStylesheet
      );
    }
    this.#positionStylesheet = undefined;
    this.#alignmentStylesheet = undefined;
    this.#styleRoot = undefined;
  }

  #onSort = (e: Event) => {
    this.ariaSort = (e as CustomEvent<{ next: string }>).detail.next;
  };

  willUpdate(props: PropertyValues<this>) {
    if (props.has('width') && this.width && Number.isFinite(Number(this.width))) {
      this.width = `${this.width}px`; // eslint-disable-line local/stateless-property
    }
  }

  updated(props: PropertyValues<this>) {
    super.updated(props);

    const indexChanged = props.has('ariaColIndex');
    const positionChanged = props.has('position');
    if (indexChanged || props.has('columnAlign')) {
      this.#computeColumnAlignment();
    }
    if (indexChanged || positionChanged) {
      this.#computeColumnPositions();
    }

    if (positionChanged || (props.has('width') && props.get('width') !== this.width)) {
      this.dispatchEvent(new CustomEvent('nve-grid-column-resize', { bubbles: true, composed: true }));
    }
  }

  #positionStylesheet?: CSSStyleSheet;
  #styleRoot?: Document | ShadowRoot;
  #alignmentStylesheet?: CSSStyleSheet;

  /** @private Refresh column-owned rules after the header settles its current order and widths. */
  refreshLayout(position?: FixedColumnPosition) {
    this.#computeColumnAlignment();
    this.#computeColumnPositions(position);
  }

  #computeColumnPositions(position?: FixedColumnPosition) {
    const header = this.parentElement;
    const grid = header?.parentElement;
    if (!this.isConnected || !header || !grid) return;
    if (!this.ariaColIndex || this.position !== 'fixed') {
      this.removeAttribute('left');
      this.removeAttribute('right');
      this.#positionStylesheet?.replaceSync('');
      return;
    }

    const fixedPosition = position ?? this.#measureFixedPosition(header, grid);
    if (fixedPosition) this.#applyFixedPosition(grid, fixedPosition);
  }

  #measureFixedPosition(header: HTMLElement, grid: HTMLElement) {
    const columns = getGridHeaderColumns(header);
    const layout = this.assignedSlot?.parentElement ?? header;
    return measureFixedColumnPositions(columns, layout, grid)?.get(this);
  }

  #applyFixedPosition(grid: HTMLElement, { side, offset, hasFixedNeighbor }: FixedColumnPosition) {
    const selector = columnAndCellSelector(grid, this.ariaColIndex);
    const positionStyle = `
        ${selector} {
          position: sticky;
          z-index: 99;
          ${side}: ${offset}px;
        }
      `;
    const borderStyle = hasFixedNeighbor ? '' : this.#buildBorderStyle(selector, side);
    const combinedStyle = `${positionStyle}\n${borderStyle}`;

    if (this.#positionStylesheet) {
      this.#positionStylesheet.replaceSync(combinedStyle);
    } else if (this.#styleRoot) {
      const stylesheet = new CSSStyleSheet();
      stylesheet.replaceSync(combinedStyle);
      this.#styleRoot.adoptedStyleSheets = [...this.#styleRoot.adoptedStyleSheets, stylesheet];
      this.#positionStylesheet = stylesheet;
    }

    this.setAttribute(side, '');
    this.removeAttribute(side === 'left' ? 'right' : 'left');
  }

  #buildBorderStyle(selector: string, side: 'left' | 'right') {
    return `
        ${selector} {
          box-shadow: var(--scroll-shadow);
          clip-path: inset(0px ${side === 'left' ? '-4px' : '0'} 0px ${side === 'right' ? '-4px' : '0'});
          --border-${side === 'right' ? 'left' : 'right'}: var(--nve-ref-border-width-sm) solid var(--nve-ref-border-color-muted);
        }
      `;
  }

  #computeColumnAlignment() {
    if (!this.isConnected || !this.#grid) return;
    const rule =
      !this.ariaColIndex || this.columnAlign === undefined
        ? ''
        : `${columnAndCellSelector(this.#grid, this.ariaColIndex)} {
          --justify-content: ${this.columnAlign}
        }`;
    if (this.#alignmentStylesheet) {
      this.#alignmentStylesheet.replaceSync(rule);
    } else if (rule && this.#styleRoot) {
      const stylesheet = new CSSStyleSheet();
      stylesheet.replaceSync(rule);
      this.#styleRoot.adoptedStyleSheets = [...this.#styleRoot.adoptedStyleSheets, stylesheet];
      this.#alignmentStylesheet = stylesheet;
    }
  }
}
