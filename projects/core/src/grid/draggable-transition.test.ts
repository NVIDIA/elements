// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Grid } from '@nvidia-elements/core/grid';
import type { DraggableDropDetail, DraggableEndDetail } from '@nvidia-elements/foundations/draggable-list';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import '@nvidia-elements/core/grid/define.js';
import '@nvidia-elements/core/grid/draggable-rows/define.js';
import '@nvidia-elements/core/grid/draggable-columns/define.js';

function pressKey(handle: HTMLElement, key: string) {
  const options = { key, bubbles: true, composed: true, cancelable: true };
  handle.dispatchEvent(new KeyboardEvent('keydown', options));
  handle.dispatchEvent(new KeyboardEvent('keyup', options));
}

function requestReorder(handle: HTMLElement) {
  handle.focus();
  pressKey(handle, 'Enter');
  pressKey(handle, 'End');
  pressKey(handle, 'Enter');
}

describe('grid drop transitions', () => {
  let fixture: HTMLElement;
  let grid: Grid;
  let update: StartViewTransitionOptions['update'];
  let start: ReturnType<typeof vi.fn<(options: StartViewTransitionOptions) => { ready: Promise<void> }>>;
  let events: ('drop' | 'end')[];
  let end: ReturnType<typeof vi.fn<(event: CustomEvent<DraggableEndDetail>) => void>>;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-grid draggable-rows draggable-columns aria-label="Jobs">
        <nve-grid-header>
          <nve-grid-column>Job<nve-drag-handle aria-label="Move job column"></nve-drag-handle></nve-grid-column>
          <nve-grid-column>Status</nve-grid-column>
        </nve-grid-header>
        <nve-grid-row
          ><nve-grid-cell>A<nve-drag-handle aria-label="Move A"></nve-drag-handle></nve-grid-cell
          ><nve-grid-cell>Ready</nve-grid-cell></nve-grid-row
        >
        <nve-grid-row><nve-grid-cell>B</nve-grid-cell><nve-grid-cell>Done</nve-grid-cell></nve-grid-row>
      </nve-grid>
    `);
    grid = fixture.querySelector('nve-grid')!;
    await elementIsStable(grid);
    update = undefined;
    start = vi.fn(options => {
      update = options.update;
      return { ready: Promise.resolve() };
    });
    Object.defineProperty(grid, 'startViewTransition', { value: start });
    events = [];
    end = vi.fn(() => events.push('end'));
    grid.addEventListener('draggable-drop', () => events.push('drop'));
    grid.addEventListener('draggable-end', end);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  async function verifyReorder(axis: 'row' | 'column') {
    const handle = grid.querySelector<HTMLElement>(`nve-grid-${axis} nve-drag-handle`)!;
    const source = handle.closest(`nve-grid-${axis}`)!;
    grid.addEventListener('draggable-drop', ({ detail }: CustomEvent<DraggableDropDetail>) => {
      detail.target.after(detail.source);
      if (axis === 'column') {
        for (const row of grid.querySelectorAll('nve-grid-row')) row.append(row.firstElementChild!);
      }
    });

    requestReorder(handle);
    expect(start).toHaveBeenCalledExactlyOnceWith({
      update: expect.any(Function),
      types: [`nve-grid-${axis}-reorder`]
    });
    expect(events).toEqual([]);
    expect(source.nextElementSibling).toBeTruthy();

    await update?.();
    expect(events).toEqual(['drop', 'end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(true);
    expect(source.nextElementSibling).toBeNull();
    expect(document.activeElement).toBe(handle);
  }

  it('wraps a plain row reorder and restores focus after dispatch', async () => {
    await verifyReorder('row');
  });

  it('wraps a plain column reorder and restores focus after dispatch', async () => {
    await verifyReorder('column');
  });

  it('applies reduced-motion drops synchronously', () => {
    const noMotion = window.matchMedia('not all');
    vi.spyOn(window, 'matchMedia').mockReturnValue(noMotion);
    requestReorder(grid.querySelector('nve-grid-row nve-drag-handle')!);
    expect(start).not.toHaveBeenCalled();
    expect(events).toEqual(['drop', 'end']);
  });

  it('cancels a deferred drop when its target disappears', async () => {
    requestReorder(grid.querySelector('nve-grid-row nve-drag-handle')!);
    grid.querySelector('nve-grid-row:last-child')!.remove();
    await update?.();
    expect(events).toEqual(['end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(false);
  });

  it('cancels a deferred drop when the grid disconnects and reconnects', async () => {
    requestReorder(grid.querySelector('nve-grid-row nve-drag-handle')!);
    grid.remove();
    fixture.append(grid);
    await elementIsStable(grid);

    await update?.();
    expect(events).toEqual(['end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(false);
  });

  it('cancels a deferred drop when another pickup starts', async () => {
    requestReorder(grid.querySelector('nve-grid-row nve-drag-handle')!);
    const handle = grid.querySelector('nve-grid-column nve-drag-handle')!;
    pressKey(handle, 'Enter');
    expect(events).toEqual(['end']);
    await update?.();
    expect(events).toEqual(['end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(false);
    pressKey(handle, 'Escape');
  });

  it('falls back to a synchronous drop when startViewTransition throws', () => {
    start.mockImplementation(() => {
      throw new DOMException('Unsupported', 'NotSupportedError');
    });
    const handle = grid.querySelector<HTMLElement>('nve-grid-row nve-drag-handle');
    if (handle) requestReorder(handle);
    expect(start).toHaveBeenCalledOnce();
    expect(events).toEqual(['drop', 'end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(true);
  });

  it('ignores a rejected transition ready promise', async () => {
    const ready = Promise.reject(new DOMException('Skipped', 'AbortError'));
    start.mockImplementation(options => {
      update = options.update;
      return { ready };
    });
    const handle = grid.querySelector<HTMLElement>('nve-grid-row nve-drag-handle');
    if (handle) requestReorder(handle);
    await ready.catch(() => undefined);
    await update?.();
    expect(events).toEqual(['drop', 'end']);
    expect(end.mock.calls[0][0].detail.dropped).toBe(true);
  });
});
