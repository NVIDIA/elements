// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type * as gpu from '../gpu/platform.js';
import { TEXTURE_USAGE, supportsSceneGPUDrawPass, supportsSceneRenderTargets } from '../gpu/platform.js';
import { destroyGPUResources, withResourceRollback } from '../gpu/uploaded-buffer.js';
import type { GeometryRenderer } from './geometry-renderer.js';
import { isTransparentItem, type SceneRenderItem } from './render-items.js';
import {
  clearColorPair,
  createColorAttachment,
  createDepthAttachment,
  createFrameTexture,
  createRenderPassDescriptor,
  type LinearColor
} from './render-pass.js';
import { createCompositePipeline, OIT_ACCUMULATION_FORMAT, OIT_REVEALAGE_FORMAT } from './transparency.js';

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

interface MultisampleTargets {
  readonly color: gpu.SceneGPUTexture;
  readonly colorView: gpu.SceneGPUTextureView;
  readonly depth: gpu.SceneGPUTexture;
  readonly depthView: gpu.SceneGPUTextureView;
  readonly bindGroup: gpu.SceneGPUBindGroup;
}

interface RenderContext {
  readonly format: string;
  readonly resolve?: gpu.SceneGPURenderPipeline;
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
  #multisample?: MultisampleTargets;
  readonly #sampleCount: gpu.SceneSampleCount;

  constructor(sampleCount: gpu.SceneSampleCount = 1) {
    this.#sampleCount = sampleCount;
  }

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGPUDevice, format: string): void {
    this.disconnect();
    if (!supportsSceneRenderTargets(device)) return;
    const msaa = this.#sampleCount === 4;
    this.#context = {
      canvas,
      device,
      format,
      width: 0,
      height: 0,
      pipeline: createCompositePipeline(device, format, msaa ? 'resolve-oit' : 'blend'),
      resolve: msaa ? createCompositePipeline(device, format, 'resolve') : undefined
    };
  }

  invalidateSize(): void {
    destroyGPUResources(this.#depth?.texture, this.#oit?.textures[0], this.#oit?.textures[1]);
    destroyGPUResources(this.#multisample?.color, this.#multisample?.depth);
    this.#multisample = undefined;
    this.#depth = undefined;
    this.#oit = undefined;
  }

  disconnect(): void {
    this.invalidateSize();
    this.#context = undefined;
  }

  getMultisampleTargets(): MultisampleTargets | undefined {
    if (this.#sampleCount === 1) return undefined;
    const context = this.#contextForCanvas();
    if (!context?.resolve) return undefined;
    return (this.#multisample ??= createMultisampleTargets(context, context.resolve));
  }

  /** Picking always uses single-sample depth, even when color rendering uses four samples. */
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
    return (this.#oit ??= createOitResources(context, this.getMultisampleTargets()?.colorView));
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

  encodeFrame(
    frame: Omit<ColorFrame, 'depthView'> & { readonly clearColor: LinearColor },
    geometry: Pick<GeometryRenderer, 'drawItems'>
  ): void {
    const { encoder, colorView, items, clearColor } = frame;
    const multisample = this.getMultisampleTargets();
    const depthView = multisample?.depthView ?? this.getDepthView();
    const oit = items.some(isTransparentItem) ? this.getOitResources() : undefined;
    const opaque = encoder.beginRenderPass(
      createRenderPassDescriptor(
        [createColorAttachment(multisample?.colorView ?? colorView, clearColor)],
        createDepthAttachment(depthView, 'clear')
      )
    );
    geometry.drawItems(opaque, items, false);
    opaque.end();
    if (oit) this.encodeTransparency({ encoder, colorView, depthView, items }, geometry, oit);
    else if (multisample) {
      this.#composite(encoder, colorView, { pipeline: this.#context?.resolve, bindGroup: multisample.bindGroup });
    }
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

    this.#composite(encoder, colorView, {
      pipeline: this.#context?.pipeline,
      bindGroup: oit.bindGroup,
      depth: this.#multisample ? undefined : depth
    });
  }

  #composite(
    encoder: gpu.SceneGPUCommandEncoder,
    colorView: gpu.SceneGPUTextureView,
    {
      pipeline,
      bindGroup,
      depth
    }: {
      pipeline?: gpu.SceneGPURenderPipeline;
      bindGroup: gpu.SceneGPUBindGroup;
      depth?: gpu.SceneGPURenderPassDescriptor['depthStencilAttachment'];
    }
  ): void {
    const clear = this.#multisample ? { r: 0, g: 0, b: 0, a: 0 } : undefined;
    const composite = encoder.beginRenderPass(
      createRenderPassDescriptor([createColorAttachment(colorView, clear)], depth)
    );
    if (pipeline && supportsSceneGPUDrawPass(composite)) {
      composite.setPipeline(pipeline);
      composite.setBindGroup(0, bindGroup);
      composite.draw(3);
    }
    composite.end();
  }
}

function createMultisampleTargets(context: RenderContext, pipeline: gpu.SceneGPURenderPipeline): MultisampleTargets {
  return withResourceRollback(track => {
    const size = { ...context, sampleCount: 4 } as const;
    const color = track(createFrameTexture(size, context.format, TEXTURE_USAGE.TEXTURE_BINDING));
    const depth = track(createFrameTexture(size, 'depth24plus'));
    const colorView = color.createView();
    const bindGroup = context.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: colorView }]
    });
    return { color, colorView, depth, depthView: depth.createView(), bindGroup };
  });
}

function createOitResources(context: RenderContext, colorView?: gpu.SceneGPUTextureView): OitResources {
  return withResourceRollback(track => {
    const size = colorView ? ({ ...context, sampleCount: 4 } as const) : context;
    const accumulation = track(createFrameTexture(size, OIT_ACCUMULATION_FORMAT, TEXTURE_USAGE.TEXTURE_BINDING));
    const revealage = track(createFrameTexture(size, OIT_REVEALAGE_FORMAT, TEXTURE_USAGE.TEXTURE_BINDING));
    const accumulationView = accumulation.createView();
    const revealageView = revealage.createView();
    const bindGroup = context.device.createBindGroup({
      layout: context.pipeline.getBindGroupLayout(0),
      entries: (colorView ? [colorView, accumulationView, revealageView] : [accumulationView, revealageView]).map(
        (resource, binding) => ({ binding, resource })
      )
    });
    return {
      textures: [accumulation, revealage],
      attachments: clearColorPair(accumulationView, revealageView),
      bindGroup
    };
  });
}
