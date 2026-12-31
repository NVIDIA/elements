// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import {
  TEXTURE_USAGE,
  type SceneGPURenderPassDescriptor,
  type SceneGPUTextureView,
  type SceneGPUTexture,
  type SceneRenderTargetDevice
} from '../gpu/platform.js';

type ColorAttachment = NonNullable<SceneGPURenderPassDescriptor['colorAttachments'][number]>;
type DepthAttachment = NonNullable<SceneGPURenderPassDescriptor['depthStencilAttachment']>;

export type LinearColor = NonNullable<ColorAttachment['clearValue']>;

export function createColorAttachment(view: SceneGPUTextureView, clearValue?: LinearColor): ColorAttachment {
  return clearValue
    ? { view, clearValue, loadOp: 'clear', storeOp: 'store' }
    : { view, loadOp: 'load', storeOp: 'store' };
}

/** Shader passes use the same empty sample values for paired color attachments. */
export function clearColorPair(first: SceneGPUTextureView, second: SceneGPUTextureView): readonly ColorAttachment[] {
  return [
    createColorAttachment(first, { r: 0, g: 0, b: 0, a: 0 }),
    createColorAttachment(second, { r: 1, g: 0, b: 0, a: 0 })
  ];
}

export function createFrameTexture(
  {
    device,
    width,
    height,
    sampleCount
  }: {
    readonly device: SceneRenderTargetDevice;
    readonly width: number;
    readonly height: number;
    readonly sampleCount?: 4;
  },
  format: string,
  additionalUsage = 0
): SceneGPUTexture {
  return device.createTexture({
    size: [width, height],
    format,
    ...(sampleCount ? { sampleCount } : {}),
    usage: TEXTURE_USAGE.RENDER_ATTACHMENT | additionalUsage
  });
}

export function createDepthAttachment(
  view: SceneGPUTextureView | null,
  depthLoadOp: DepthAttachment['depthLoadOp'],
  depthStoreOp: DepthAttachment['depthStoreOp'] = 'store'
): DepthAttachment | undefined {
  if (!view) return undefined;
  return depthLoadOp === 'clear'
    ? { view, depthClearValue: 1, depthLoadOp, depthStoreOp }
    : { view, depthLoadOp, depthStoreOp };
}

export function createRenderPassDescriptor(
  colorAttachments: SceneGPURenderPassDescriptor['colorAttachments'],
  depthStencilAttachment?: DepthAttachment
): SceneGPURenderPassDescriptor {
  return depthStencilAttachment ? { colorAttachments, depthStencilAttachment } : { colorAttachments };
}
