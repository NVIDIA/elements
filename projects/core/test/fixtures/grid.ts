// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/grid/define.js';

const grid = document.createElement('nve-grid');
grid.style.cssText = 'width:960px; --scroll-height:360px';
grid.setAttribute('aria-label', 'Scrolling records');
const header = document.createElement('nve-grid-header');
const frame = () => new Promise<number>(requestAnimationFrame);

function createRow(index: number) {
  const row = document.createElement('nve-grid-row');
  for (let column = 0; column < 8; column++) {
    const cell = document.createElement('nve-grid-cell');
    cell.textContent = `${index}:${column}`;
    row.append(cell);
  }
  return row;
}

const rows = Array.from({ length: 120 }, (_, index) => createRow(index));

async function initialize() {
  for (let column = 0; column < 8; column++) {
    const cell = document.createElement('nve-grid-column');
    cell.textContent = `Column ${column}`;
    header.append(cell);
  }
  grid.append(header, ...rows);
  document.body.append(grid);
  await grid.updateComplete;
  await frame();
  await frame();
}

export const ready = initialize();

export async function sample(steps: number) {
  if (!Number.isSafeInteger(steps) || steps < 2) throw new RangeError('Expected at least two updates.');
  const scroller = grid.shadowRoot?.querySelector('[part="_scrollbox"]');
  if (!scroller || scroller.scrollHeight <= scroller.clientHeight) throw new Error('Grid did not overflow.');
  const latency: number[] = [];
  const checkpoints = [];
  const distance = scroller.scrollHeight - scroller.clientHeight;
  await frame();
  for (let step = 0; step < steps; step++) {
    const start = performance.now();
    const target = (distance * step) / (steps - 1);
    await grid.scrollTo({ top: target, behavior: 'instant' });
    rows.forEach((row, index) => {
      if (row.firstElementChild) row.firstElementChild.textContent = `${index}-${step}`;
    });
    await frame();
    latency.push(performance.now() - start);
    if (step === 0 || step === Math.floor(steps / 2) || step === steps - 1) {
      checkpoints.push({ step, offset: target - scroller.scrollTop, visible: visibleRecords(scroller) });
    }
  }
  return { latency, checkpoints };
}

function visibleRecords(scroller: Element) {
  const { top, bottom } = scroller.getBoundingClientRect();
  const start = Math.max(top, header.getBoundingClientRect().bottom);
  return rows.flatMap((row, index) => {
    const cell = row.firstElementChild;
    if (!(cell instanceof HTMLElement)) throw new Error('Missing grid cell.');
    const rect = cell.getBoundingClientRect();
    if (rect.bottom <= start || rect.top >= bottom) return [];
    if (!cell.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      throw new Error('Hidden grid cell.');
    const text = document.createRange();
    text.selectNodeContents(cell);
    const bounds = text.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) throw new Error('Missing rendered grid text.');
    if (bounds.bottom <= start || bounds.top >= bottom) return [];
    return [{ index, text: text.toString() }];
  });
}
