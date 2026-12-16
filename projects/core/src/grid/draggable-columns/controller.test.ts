// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import '@nvidia-elements/core/grid/draggable-columns/define.js';
import '@nvidia-elements/core/grid/define.js';

it('enables only columns and applies grid flag changes after creation', async () => {
  const fixture = await createFixture(html`
    <nve-grid aria-label="Jobs" draggable-rows draggable-columns>
      <nve-grid-header
        ><nve-grid-column>Job<nve-drag-handle aria-label="Move job column"></nve-drag-handle></nve-grid-column
      ></nve-grid-header>
      <nve-grid-row><nve-grid-cell>Training</nve-grid-cell></nve-grid-row>
    </nve-grid>
  `);
  try {
    const grid = fixture.querySelector('nve-grid')!;
    const row = grid.querySelector('nve-grid-row')!;
    const column = grid.querySelector('nve-grid-column')!;
    await elementIsStable(grid);
    expect(customElements.get('nve-drag-handle')).toBeDefined();
    expect(column.draggable).toBe(true);
    expect(row.draggable).toBe(false);

    grid.removeAttribute('draggable-columns');
    await grid.updateComplete;
    expect(column.draggable).toBe(false);

    grid.draggableColumns = true;
    await grid.updateComplete;
    expect(column.draggable).toBe(true);
  } finally {
    removeFixture(fixture);
  }
});
