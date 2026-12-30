// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../gpu/platform.js';
import { TEXTURE_USAGE, supportsSceneGPUDrawPass, supportsSceneRenderTargets } from '../gpu/platform.js';
import {
  clearColorPair,
  createColorAttachment,
  createDepthAttachment,
  createFrameTexture,
  createRenderPassDescriptor
} from './render-pass.js';
import { createOitCompositePipeline, OIT_ACCUMULATION_FORMAT, OIT_REVEALAGE_FORMAT } from './transparency.js';

export interface OitResources {
  readonly accumulation: gpu.SceneGPUTexture;
  readonly accumulationView: gpu.SceneGPUTextureView;
  readonly bindGroup: gpu.SceneGPUBindGroup;
  readonly revealage: gpu.SceneGPUTexture;
  readonly revealageView: gpu.SceneGPUTextureView;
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
    this.#depth?.texture.destroy?.();
    this.#oit?.accumulation.destroy?.();
    this.#oit?.revealage.destroy?.();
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

  createOitPassDescriptor(
    oit: OitResources,
    depthView: gpu.SceneGPUTextureView | null
  ): gpu.SceneGPURenderPassDescriptor {
    return createRenderPassDescriptor(
      clearColorPair(oit.accumulationView, oit.revealageView),
      createDepthAttachment(depthView, 'load')
    );
  }

  createCompositePassDescriptor(options: {
    readonly colorView: gpu.SceneGPUTextureView;
    readonly depthView: gpu.SceneGPUTextureView | null;
    readonly occlusionQuerySet?: gpu.SceneGPUQuerySet;
  }): gpu.SceneGPURenderPassDescriptor {
    return createRenderPassDescriptor(
      [createColorAttachment(options.colorView)],
      createDepthAttachment(options.depthView, 'load'),
      options.occlusionQuerySet
    );
  }

  drawComposite(pass: gpu.SceneGPURenderPass, oit: OitResources): void {
    const pipeline = this.#context?.pipeline;
    if (!pipeline || !supportsSceneGPUDrawPass(pass)) return;
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, oit.bindGroup);
    pass.draw(3);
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
  return { accumulation, accumulationView, bindGroup, revealage, revealageView };
}
