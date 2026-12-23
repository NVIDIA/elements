// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
// eslint-disable-next-line no-restricted-imports -- Verify the emitted bundle rather than the source entrypoint.
import { Badge, Grid } from '../dist/bundles/index.js';

describe('cdn bundle', () => {
  it('should mark the global state as the bundled build', () => {
    expect(globalThis.NVE_ELEMENTS.state.bundle).toBe(true);
  });

  it('should mark the global state as the bundled build when loading the source entrypoint', async () => {
    const previous = globalThis.NVE_ELEMENTS.state.bundle;
    globalThis.NVE_ELEMENTS.state.bundle = false;

    try {
      const bundle = await import('./bundle.js');
      expect(globalThis.NVE_ELEMENTS.state.bundle).toBe(true);
      expect(bundle.Badge.metadata.tag).toBe('nve-badge');
    } finally {
      globalThis.NVE_ELEMENTS.state.bundle = previous;
    }
  });

  it('should export component constructors from the bundle', () => {
    expect(Badge.metadata.tag).toBe('nve-badge');
  });

  it('should register bundled custom elements', () => {
    for (const tag of ['nve-badge', 'nve-button', 'nve-card-content', 'nve-page', 'nve-tabs-item']) {
      expect(customElements.get(tag)).toBeDefined();
    }
  });

  it('enables row and column dragging from the bundle when the grid opts in', async () => {
    const fixture = await createFixture(html`
      <nve-grid aria-label="Jobs" draggable-rows draggable-columns>
        <nve-grid-header><nve-grid-column>Job</nve-grid-column></nve-grid-header>
        <nve-grid-row><nve-grid-cell>Training</nve-grid-cell></nve-grid-row>
      </nve-grid>
    `);

    try {
      const grid = fixture.querySelector<Grid>('nve-grid')!;
      const row = grid.querySelector('nve-grid-row')!;
      const column = grid.querySelector('nve-grid-column')!;
      await elementIsStable(grid);

      expect(customElements.get('nve-grid')).toBe(Grid);
      expect(row.draggable).toBe(true);
      expect(column.draggable).toBe(true);
    } finally {
      removeFixture(fixture);
    }
  });
});
