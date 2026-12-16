// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it } from 'vitest';

import { DragHandle } from '@nvidia-elements/core/drag-handle';

import { ssrRunner } from '@internals/vite';
import '@nvidia-elements/core/drag-handle/define.js';

describe(DragHandle.metadata.tag, () => {
  it('should render the fixed grip in the default state', async () => {
    await verifyRenderedGrip(html`<nve-drag-handle aria-label="Move item"></nve-drag-handle>`);
  });

  it('should render the fixed grip when pressed', async () => {
    await verifyRenderedGrip(html`<nve-drag-handle pressed aria-label="Move item"></nve-drag-handle>`);
  });

  it('should render the fixed grip when disabled', async () => {
    await verifyRenderedGrip(html`<nve-drag-handle disabled aria-label="Move item"></nve-drag-handle>`);
  });
});

async function verifyRenderedGrip(template: ReturnType<typeof html>) {
  const result = await ssrRunner.render(template);
  expect(result).toContain('shadowroot="open"');
  expect(result).toContain('nve-drag-handle');
  expect(result).toContain('name="drag"');
  expect(result).toContain('aria-hidden="true"');
}
