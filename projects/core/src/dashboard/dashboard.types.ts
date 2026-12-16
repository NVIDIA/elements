// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** Zero-based grid placement. Columns count from inline start (right in RTL); rows count from the top. Spans are positive cell counts. */
export interface DashboardGridPlacement {
  column: number;
  row: number;
  columnSpan: number;
  rowSpan: number;
}

export interface DashboardItem extends DashboardGridPlacement {
  id: string;
}

/** Grid and placements of the currently owned panels. */
export interface DashboardLayout {
  version: 1;
  grid: {
    flow: 'vertical' | 'horizontal';
    tracks: number;
  };
  items: DashboardItem[];
}

/** Allowed panel spans in columns and rows, independent of pixel sizing. */
export interface DashboardSpanConstraints {
  readonly id: string;
  readonly minColumnSpan: number;
  readonly minRowSpan: number;
  readonly maxColumnSpan: number;
  readonly maxRowSpan: number;
}

/** Inputs shared by panel command queries and command sources. */
export interface DashboardPanelCommandContext {
  /** Accepts the command source's value. Panel queries use their own identity instead. */
  readonly value?: string | null;
  /** Integer grid placement for --place; --move-to-start uses only its bounded-axis coordinate. */
  readonly placement?: DashboardGridPlacement;
}

/** Command source inputs when addressing a dashboard rather than a panel. */
export interface DashboardCommandContext extends DashboardPanelCommandContext {
  /** Panel ID, matching the invoking control's value. */
  readonly value?: string | null;
}
