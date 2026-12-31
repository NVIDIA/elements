// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../gpu/platform.js';
import { TEXTURE_USAGE, supportsSceneGPUDrawPass, supportsSceneRenderTargets } from '../gpu/platform.js';
import { destroyGPUResources } from '../gpu/uploaded-buffer.js';
import type { GeometryRenderer } from './geometry-renderer.js';
import type { SceneRenderItem } from './render-items.js';
import {
  clearColorPair,
  createColorAttachment,
  createDepthAttachment,
  createFrameTexture,
  createRenderPassDescriptor
} from './render-pass.js';
import { createOitCompositePipeline, OIT_ACCUMULATION_FORMAT, OIT_REVEALAGE_FORMAT } from './transparency.js';

export interface OitResources {
  readonly textures: readonly [accumulation: gpu.SceneGPUTexture, revealage: gpu.SceneGPUTexture];
  readonly attachments: gpu.SceneGPURenderPassDescriptor['colorAttachments'];
  readonly bindGroup: gpu.SceneGPUBindGroup;
}

export interface ColorFrame {
  readonly colorView: gpu.SceneGPUTextureView;
  readonly depthView: gpu.SceneGPUTextureView | null;
  readonly encoder: gpu.SceneGPUCommandEncoder;
  readonly items: readonly SceneRenderItem[];
}

interface RenderContext {
  readonly canvas: HTMLCanvasElement;
  readonly device: gpu.SceneRenderTargetDevice;
  readonly pipeline: gpu.SceneGPURenderPipeline;
  width: number;
  height: number;
}

export class RenderTargets {
  #context?: RenderContext;
  #depth?: { readonly texture: gpu.SceneGPUTexture; readonly view: gpu.SceneGPUTextureView };
  #oit?: OitResources;

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGPUDevice, format: string): void {
    this.disconnect();
    if (!supportsSceneRenderTargets(device)) return;
    this.#context = { canvas, device, pipeline: createOitCompositePipeline(device, format), width: 0, height: 0 };
  }

  invalidateSize(): void {
    destroyGPUResources(this.#depth?.texture, this.#oit?.textures[0], this.#oit?.textures[1]);
    this.#depth = undefined;
    this.#oit = undefined;
  }

  disconnect(): void {
    this.invalidateSize();
    this.#context = undefined;
  }

  getDepthView(): gpu.SceneGPUTextureView | null {
    const context = this.#contextForCanvas();
    if (!context) return null;
    if (!this.#depth) {
      const texture = createFrameTexture(context, 'depth24plus');
      this.#depth = { texture, view: texture.createView() };
    }
    return this.#depth.view;
  }

  getOitResources(): OitResources | undefined {
    const context = this.#contextForCanvas();
    if (!context) return undefined;
    return (this.#oit ??= createOitResources(context));
  }

  #contextForCanvas(): RenderContext | undefined {
    const context = this.#context;
    if (!context) return undefined;
    const { width, height } = context.canvas;
    if (width !== context.width || height !== context.height) {
      this.invalidateSize();
      context.width = width;
      context.height = height;
    }
    return context;
  }

  encodeTransparency(
    { encoder, colorView, depthView, items }: ColorFrame,
    geometry: Pick<GeometryRenderer, 'drawItems'>,
    oit: OitResources
  ): void {
    const depth = createDepthAttachment(depthView, 'load');
    const transparent = encoder.beginRenderPass(createRenderPassDescriptor(oit.attachments, depth));
    geometry.drawItems(transparent, items, true);
    transparent.end();

    const composite = encoder.beginRenderPass(createRenderPassDescriptor([createColorAttachment(colorView)], depth));
    const pipeline = this.#context?.pipeline;
    if (pipeline && supportsSceneGPUDrawPass(composite)) {
      composite.setPipeline(pipeline);
      composite.setBindGroup(0, oit.bindGroup);
      composite.draw(3);
    }
    composite.end();
  }
}

function createOitResources(context: RenderContext): OitResources {
  const accumulation = createFrameTexture(context, OIT_ACCUMULATION_FORMAT, TEXTURE_USAGE.TEXTURE_BINDING);
  const revealage = createFrameTexture(context, OIT_REVEALAGE_FORMAT, TEXTURE_USAGE.TEXTURE_BINDING);
  const accumulationView = accumulation.createView();
  const revealageView = revealage.createView();
  const bindGroup = context.device.createBindGroup({
    layout: context.pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: accumulationView },
      { binding: 1, resource: revealageView }
    ]
  });
  return {
    textures: [accumulation, revealage],
    attachments: clearColorPair(accumulationView, revealageView),
    bindGroup
  };
}
