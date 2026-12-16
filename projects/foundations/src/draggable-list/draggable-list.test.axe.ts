// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DraggableList } from '@nvidia-elements/foundations/draggable-list';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';
import { runAxe } from '@internals/testing/axe';
import '@nvidia-elements/foundations/draggable-list/define.js';

describe(DraggableList.metadata.tag, () => {
  let fixture: HTMLElement;
  let list: DraggableList;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-draggable-list
        ><button>Prepare data</button><button>Train model</button
        ><button nve-draggable="dropzone">Move to end</button></nve-draggable-list
      >
    `);
    list = fixture.querySelector('nve-draggable-list')!;
    await elementIsStable(list);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should preserve content semantics in a vertical list', async () => {
    expect((await runAxe(['nve-draggable-list'])).violations).toHaveLength(0);
  });

  it('should preserve content semantics in a horizontal list', async () => {
    list.orientation = 'horizontal';
    await elementIsStable(list);
    expect((await runAxe(['nve-draggable-list'])).violations).toHaveLength(0);
  });

  it('should preserve content semantics when disabled', async () => {
    list.disabled = true;
    await elementIsStable(list);
    expect((await runAxe(['nve-draggable-list'])).violations).toHaveLength(0);
  });

  it('should preserve content semantics after pickup', async () => {
    list.querySelector('button')!.click();
    await elementIsStable(list);
    expect((await runAxe(['nve-draggable-list'])).violations).toHaveLength(0);
  });
});
