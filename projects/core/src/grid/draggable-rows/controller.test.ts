// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { expect, it, vi } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import '@nvidia-elements/core/drag-handle/define.js';
import '@nvidia-elements/core/grid/define.js';

it('installs row movement on a mounted grid and reconnects with one listener', async () => {
  const fixture = await createFixture(html`
    <nve-grid aria-label="Jobs" draggable-rows draggable-columns>
      <nve-grid-header><nve-grid-column>Job</nve-grid-column></nve-grid-header>
      <nve-grid-row
        ><nve-grid-cell
          ><nve-drag-handle aria-label="Move training"></nve-drag-handle>Training</nve-grid-cell
        ></nve-grid-row
      >
    </nve-grid>
  `);
  try {
    const grid = fixture.querySelector('nve-grid')!;
    const row = grid.querySelector('nve-grid-row')!;
    const column = grid.querySelector('nve-grid-column')!;
    const handle = row.querySelector<HTMLElement>('nve-drag-handle')!;
    await elementIsStable(grid);
    expect(row.draggable).toBe(false);

    await import('@nvidia-elements/core/grid/draggable-rows/define.js');
    await grid.updateComplete;
    await elementIsStable(handle);
    expect(row.draggable).toBe(true);
    expect(column.draggable).toBe(false);

    const start = vi.fn((event: Event) => event.preventDefault());
    grid.addEventListener('draggable-start', start);
    handle.click();
    expect(start).toHaveBeenCalledTimes(1);

    grid.remove();
    expect(row.draggable).toBe(false);
    handle.click();
    expect(start).toHaveBeenCalledTimes(1);

    fixture.append(grid);
    await elementIsStable(grid);
    expect(row.draggable).toBe(true);
    handle.click();
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    removeFixture(fixture);
  }
});
