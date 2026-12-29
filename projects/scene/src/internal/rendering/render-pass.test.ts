// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { createColorAttachment, createDepthAttachment, createRenderPassDescriptor } from './render-pass.js';

describe(createRenderPassDescriptor.name, () => {
  it('omits a missing depth attachment and loads color when no clear value is supplied', () => {
    const view = {};
    expect(createRenderPassDescriptor([createColorAttachment(view)], createDepthAttachment(null, 'load'))).toEqual({
      colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }]
    });
  });

  it('clears the depth attachment to one and permits a discard store operation', () => {
    const view = {};
    const clearValue = { r: 1, g: 0, b: 0, a: 0 };
    expect(
      createRenderPassDescriptor(
        [createColorAttachment(view, clearValue)],
        createDepthAttachment(view, 'clear', 'discard')
      )
    ).toEqual({
      colorAttachments: [{ view, clearValue, loadOp: 'clear', storeOp: 'store' }],
      depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' }
    });
  });
});
