// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/viewport/detailset/define.js';

const frame = () => new Promise<number>(requestAnimationFrame);
const viewport = document.createElement('nve-viewport');
viewport.style.cssText = 'display:block;width:1000px;height:600px';

function createSet(index: number) {
  const set = document.createElement('nve-viewport-detailset');
  const left = index < 12 ? 120 + (index % 4) * 220 : 20_000 + index * 220;
  const top = index < 12 ? Math.floor(index / 4) * 160 : 0;
  set.style.cssText = `left:${left}px;top:${top}px;width:200px;height:140px`;
  for (const slot of ['overview', 'reduced', '']) {
    const detail = document.createElement('nve-viewport-detail');
    detail.slot = slot;
    detail.textContent = `Record ${index} ${slot || 'full'}`;
    set.append(detail);
  }
  return set;
}

const sets = Array.from({ length: 100 }, (_, index) => createSet(index));
viewport.append(...sets);
document.body.append(viewport);
export const ready = Promise.all(sets.map(set => set.updateComplete));

async function verifyLevel(level: string) {
  await frame();
  await frame();
  const active = sets.flatMap((set, index) =>
    Array.from(set.querySelectorAll('nve-viewport-detail'))
      .filter(detail => detail.eligible)
      .map(detail => ({ index, level: detail.detailLevel, slot: detail.slot }))
  );
  const [first] = sets;
  if (!first) throw new Error('Missing detail set.');
  const visibleSlots = first.shadowRoot?.querySelectorAll('.representation:not([inert]) slot');
  return {
    level,
    active,
    pan: viewport.getTransform().x,
    left: first.getBoundingClientRect().left,
    rendered: Array.from(visibleSlots ?? [], slot => slot.getAttribute('name') ?? '')
  };
}

export async function sample(steps: number) {
  if (!Number.isSafeInteger(steps) || steps < 2) throw new RangeError('Expected at least two frames.');
  const intervals: number[] = [];
  const levels = [];
  for (const direction of [1, -1]) {
    let last = await frame();
    for (let index = 0; index < steps; index++) {
      const progress = direction === 1 ? index / (steps - 1) : 1 - index / (steps - 1);
      // eslint-disable-next-line id-length -- The viewport names its horizontal coordinate x.
      viewport.x = progress * 100;
      viewport.scale = 0.4 + progress * 0.2;
      const now = await frame();
      intervals.push(now - last);
      last = now;
    }
    levels.push(await verifyLevel(direction === 1 ? 'full' : 'reduced'));
  }
  return { intervals, levels, pan: viewport.getTransform().x, scale: viewport.scale };
}
