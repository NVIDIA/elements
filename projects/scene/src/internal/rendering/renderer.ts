// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { srgbByteToLinear } from '../color/color.js';
import type * as gpu from '../gpu/platform.js';
import { getSrgbCanvasViewFormat, scenePlatform, supportsSceneGeometryRendering } from '../gpu/platform.js';
import type { SharedDeviceLease } from '../gpu/shared-device.service.js';
import type { PickScope, ScenePickRequest, ScenePickResult } from '../interaction/picking/routing.js';
import type { Matrix4, PreciseMat4 } from '../math/types.js';
import { DeferredResourceTask } from './deferred-resource.js';
import type { GeometryRenderer } from './geometry-renderer.js';
import type { PickRenderer } from './picking/renderer.js';
import {
  hasPickTargets,
  isInteractiveItem,
  isTransparentItem,
  itemRequiresGeometry,
  type SceneRenderItem
} from './render-items.js';
import {
  createColorAttachment,
  createDepthAttachment,
  createRenderPassDescriptor,
  type LinearColor
} from './render-pass.js';
import type { RenderTargets } from './render-targets.js';

export type { SceneRenderItem } from './render-items.js';
interface RenderContext {
  readonly canvas: HTMLCanvasElement;
  readonly context: gpu.SceneGPUCanvasContext;
  readonly device: gpu.SceneGPUDevice;
  readonly format: string;
}

interface RenderingSubsystems {
  readonly geometry: GeometryRenderer;
  readonly targets: RenderTargets;
}

interface SubmittedProjectionSnapshot {
  readonly canvas: HTMLCanvasElement;
  readonly cssHeight: number;
  readonly cssWidth: number;
  readonly deviceHeight: number;
  readonly deviceWidth: number;
  readonly frameTransforms?: WeakMap<HTMLElement, PreciseMat4>;
  readonly projection: PreciseMat4;
}

export class SceneRenderer {
  #clearColor: LinearColor = { r: 0, g: 0, b: 0, a: 0 };
  #clearColorSource?: string;
  #renderContext?: RenderContext;
  #frameGeneration = 0;
  #frameItems: readonly SceneRenderItem[] = [];
  #interactiveFrameItems: SceneRenderItem[] = [];
  #frameProjection?: Matrix4;
  /** Retains the first frame's geometry until submission. Null marks a completed first frame. */
  #initialFrameItems?: readonly SceneRenderItem[] | null;
  readonly #picking = new DeferredResourceTask<PickRenderer>(picking => picking.disconnect());
  readonly #rendering = new DeferredResourceTask<RenderingSubsystems>(({ geometry, targets }) => {
    geometry.disconnect();
    targets.disconnect();
  });
  #renderingFailure?: unknown;
  #submittedProjection?: SubmittedProjectionSnapshot;
  readonly #onRenderingFailure: (error: unknown) => void;
  readonly #requestRender: () => void;

  constructor(
    requestRender: () => void = () => undefined,
    onRenderingFailure: (error: unknown) => void = () => undefined
  ) {
    this.#requestRender = requestRender;
    this.#onRenderingFailure = onRenderingFailure;
  }

  get active(): boolean {
    return this.#renderContext !== undefined;
  }

  getSubmittedProjection(): (SubmittedProjectionSnapshot & { readonly rect: DOMRect }) | null {
    const snapshot = this.#submittedProjection;
    const canvas = this.#renderContext?.canvas;
    if (!snapshot || !canvas || snapshot.canvas !== canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (
      canvas.width !== snapshot.deviceWidth ||
      canvas.height !== snapshot.deviceHeight ||
      rect.width !== snapshot.cssWidth ||
      rect.height !== snapshot.cssHeight
    )
      return null;
    return { ...snapshot, rect };
  }

  async pick(request: ScenePickRequest, scope: PickScope = 'all'): Promise<ScenePickResult | null> {
    const items = scope === 'interactive' ? this.#interactiveFrameItems : this.#frameItems;
    if (!hasPickTargets(items)) return null;
    const [, picking] = await Promise.all([this.#loadRenderingSubsystems(), this.#loadPicking()]);
    if (!picking) return null;
    picking.updateFrame({ frameGeneration: this.#frameGeneration, items, projection: this.#frameProjection });
    return picking.pick(request);
  }

  initialize(canvas: HTMLCanvasElement, lease: SharedDeviceLease): void {
    const context = scenePlatform.getCanvasContext(canvas);
    if (!context) throw new DOMException('A WebGPU canvas context is unavailable.', 'NotSupportedError');
    if (this.#renderContext) this.#disconnectSubsystems();
    const renderFormat = getSrgbCanvasViewFormat(lease.format);
    context.configure({
      device: lease.device,
      format: lease.format,
      alphaMode: 'premultiplied',
      colorSpace: 'srgb',
      viewFormats: [renderFormat]
    });
    this.#renderContext = { canvas, context, device: lease.device, format: renderFormat };
  }

  disconnect(): void {
    this.#renderContext?.context.unconfigure();
    this.#disconnectSubsystems();
    this.#renderContext = undefined;
  }

  resize(width: number, height: number): boolean {
    const canvas = this.#renderContext?.canvas;
    if (!canvas) return false;
    const pixelWidth = normalizeCanvasDimension(width);
    const pixelHeight = normalizeCanvasDimension(height);
    if (canvas.width === pixelWidth && canvas.height === pixelHeight) return false;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    this.#picking.value?.invalidateSize();
    this.#rendering.value?.targets.invalidateSize();
    return true;
  }

  setBackgroundColor(source: string): boolean {
    if (source === this.#clearColorSource) return false;
    this.#clearColorSource = source;
    this.#clearColor = parseComputedBackgroundColor(source);
    return true;
  }

  render(
    items: readonly SceneRenderItem[] = [],
    viewProjection?: Matrix4,
    frameTransforms?: WeakMap<HTMLElement, PreciseMat4>
  ): boolean {
    const context = this.#renderContext;
    if (!context) return false;
    if (this.#initialFrameItems === undefined) this.#initialFrameItems = items;
    if (!this.#prepareGeometry(items, viewProjection)) return false;
    this.#submitFrame(context, items);
    this.#initialFrameItems = null;
    this.#captureSubmittedProjection(frameTransforms);
    return true;
  }

  /** Deferred pipelines and geometry request another render when their current generation is ready. */
  submittedWork(): Promise<void> | undefined {
    if (this.#initialFrameItems !== null) return undefined;
    if (this.#frameItems.some(itemRequiresGeometry) && !this.#rendering.value?.geometry.readyFor(this.#frameItems))
      return undefined;
    return this.#waitForQueue();
  }

  async #waitForQueue(): Promise<void> {
    const queue = this.#renderContext?.device.queue;
    if (!queue?.onSubmittedWorkDone)
      throw new DOMException('WebGPU queue completion is unavailable.', 'NotSupportedError');
    return queue.onSubmittedWorkDone();
  }

  /** Replaces CPU-side pick identity without encoding or submitting a color frame. */
  updateFeatureIdentity(items: readonly SceneRenderItem[]): void {
    this.#setFrameItems(items);
    this.#updatePicking();
  }

  #setFrameItems(items: readonly SceneRenderItem[]): void {
    this.#frameGeneration += 1;
    this.#frameItems = items;
    this.#interactiveFrameItems.length = 0;
    for (const item of items) {
      if (isInteractiveItem(item)) this.#interactiveFrameItems.push(item);
    }
  }

  #updatePicking(): void {
    this.#picking.value?.updateFrame({
      frameGeneration: this.#frameGeneration,
      items: this.#frameItems,
      projection: this.#frameProjection
    });
  }

  #submitFrame({ context, device, format }: RenderContext, items: readonly SceneRenderItem[]): void {
    const encoder = device.createCommandEncoder();
    this.#rendering.value?.geometry.encodeCompaction(encoder, items);
    const targets = this.#rendering.value?.targets;
    const colorView = context.getCurrentTexture().createView({ format });
    const depthView = targets?.getDepthView() ?? null;
    const oit = targets && items.some(isTransparentItem) ? targets.getOitResources() : undefined;
    const opaque = encoder.beginRenderPass(
      createRenderPassDescriptor(
        [createColorAttachment(colorView, this.#clearColor)],
        createDepthAttachment(depthView, 'clear')
      )
    );
    this.#rendering.value?.geometry.drawItems(opaque, items, false);
    opaque.end();
    const rendering = this.#rendering.value;
    if (oit && rendering)
      rendering.targets.encodeTransparency({ encoder, colorView, depthView, items }, rendering.geometry, oit);
    device.queue.submit([encoder.finish()]);
  }

  #prepareGeometry(items: readonly SceneRenderItem[], viewProjection: Matrix4 | undefined): boolean {
    this.#setFrameItems(items);
    this.#frameProjection = viewProjection;
    if (items.length > 0) void this.#loadRenderingSubsystems();
    const geometry = this.#rendering.value?.geometry;
    this.#frameProjection = geometry?.prepare(items, viewProjection) ?? viewProjection;
    this.#updatePicking();
    const initialItems = this.#initialFrameItems;
    return (
      !initialItems?.some(itemRequiresGeometry) ||
      (this.#rendering.value?.geometry.readyFor(initialItems, items) === true && this.#frameProjection !== undefined)
    );
  }

  #captureSubmittedProjection(frameTransforms?: WeakMap<HTMLElement, PreciseMat4>): void {
    const canvas = this.#renderContext?.canvas;
    const projection = this.#frameProjection;
    if (!canvas || !projection || canvas.width <= 0 || canvas.height <= 0) {
      this.#submittedProjection = undefined;
      return;
    }
    const rect = this.#rendering.value?.geometry.getPreparedCssViewport() ?? canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.#submittedProjection = undefined;
      return;
    }
    this.#submittedProjection = {
      canvas,
      cssHeight: rect.height,
      cssWidth: rect.width,
      deviceHeight: canvas.height,
      deviceWidth: canvas.width,
      frameTransforms,
      projection: new Float64Array(projection)
    };
  }

  #loadPicking(): Promise<PickRenderer | undefined> {
    if (this.#picking.value) return Promise.resolve(this.#picking.value);
    const resources = this.#renderContext;
    if (!resources) return Promise.resolve(undefined);
    return this.#picking.start({
      load: () => import('./picking/renderer.js'),
      create: ({ PickRenderer }) => {
        const picking = new PickRenderer({
          drawPickItems: (pass, items, pipelines) =>
            this.#rendering.value?.geometry.drawPickItems(pass, items, pipelines),
          getDepthView: () => this.#rendering.value?.targets.getDepthView() ?? null
        });
        const { canvas, device } = resources;
        picking.initialize(canvas, supportsSceneGeometryRendering(device) ? device : undefined);
        return picking;
      },
      onReady: () => this.#updatePicking(),
      onFailure: () => undefined,
      retry: 'after-failure'
    });
  }

  #loadRenderingSubsystems(): Promise<RenderingSubsystems | undefined> {
    if (this.#rendering.value) return Promise.resolve(this.#rendering.value);
    const resources = this.#renderContext;
    if (!resources) return Promise.resolve(undefined);
    return this.#rendering.start({
      load: () => Promise.all([import('./geometry-renderer.js'), import('./render-targets.js')]),
      create: ([{ GeometryRenderer }, { RenderTargets }]) => {
        const geometry = new GeometryRenderer(this.#requestRender, error => this.#reportRenderingFailure(error));
        const targets = new RenderTargets();
        const { canvas, device, format } = resources;
        geometry.initialize(canvas, device, format);
        targets.initialize(canvas, device, format);
        if ((this.#initialFrameItems ?? this.#frameItems).some(itemRequiresGeometry) && !geometry.active) {
          throw new DOMException('Scene geometry rendering is unavailable.', 'NotSupportedError');
        }
        return { geometry, targets };
      },
      onReady: ({ geometry }) => {
        this.#frameProjection = geometry.prepare(this.#frameItems, this.#frameProjection);
        geometry.readyFor(this.#initialFrameItems ?? this.#frameItems, this.#frameItems);
        this.#updatePicking();
        this.#requestRender();
      },
      onFailure: error => this.#reportRenderingFailure(error),
      retry: 'after-failure'
    });
  }

  #disconnectSubsystems(): void {
    this.#picking.reset();
    this.#rendering.reset();
    this.#renderingFailure = undefined;
    this.#frameGeneration = 0;
    this.#frameItems = [];
    this.#interactiveFrameItems = [];
    this.#frameProjection = undefined;
    this.#initialFrameItems = undefined;
    this.#submittedProjection = undefined;
  }

  #reportRenderingFailure(error: unknown): void {
    if (this.#renderingFailure !== undefined) return;
    this.#renderingFailure = error;
    this.#onRenderingFailure(error);
  }
}

export function parseComputedBackgroundColor(source: string): LinearColor {
  if (source === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const channels = source.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g)?.map(Number);
  if (!channels || !hasRGBChannels(channels) || channels.some(channel => !Number.isFinite(channel))) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  return {
    r: srgbByteToLinear(channels[0]),
    g: srgbByteToLinear(channels[1]),
    b: srgbByteToLinear(channels[2]),
    a: Math.min(1, Math.max(0, channels[3] ?? 1))
  };
}

function hasRGBChannels(channels: number[]): channels is [number, number, number, ...number[]] {
  return channels.length >= 3;
}

function normalizeCanvasDimension(value: number): number {
  return Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
}
