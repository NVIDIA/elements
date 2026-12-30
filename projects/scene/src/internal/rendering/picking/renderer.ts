// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { lineSegmentEnd, lineSegmentStart } from '../../algorithms/line-topology.js';
import type * as gpu from '../../gpu/platform.js';
import { TEXTURE_USAGE } from '../../gpu/platform.js';
import { withResourceRollback } from '../../gpu/uploaded-buffer.js';
import { resolveSceneFeatureId } from '../../interaction/feature-ids.js';
import type { ScenePickRequest, ScenePickResult } from '../../interaction/picking/routing.js';
import type { ScenePickTarget } from '../../interaction/picking/types.js';
import { invertPreciseMat4 } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { RangeMap, type RangeMapEntry } from '../../structures/range-map.js';
import { DeferredModuleLoad } from '../deferred-resource.js';
import { forEachPickRange, type SceneRenderItem } from '../render-items.js';
import {
  clearColorPair,
  createDepthAttachment,
  createFrameTexture,
  createRenderPassDescriptor
} from '../render-pass.js';
import type { PickPipelines } from './pipelines.js';
import { PickReadback, type PickTextures } from './readback.js';

const PICK_ATTEMPTS = 2;
const PICK_FRAME_CHANGED = Symbol('pick-frame-changed');

interface PickResources {
  readonly canvas: HTMLCanvasElement;
  readonly device: gpu.SceneGeometryDevice;
  readonly readback: PickReadback<PickTarget>;
}

type PickPixel = Pick<ScenePickRequest, 'pixelX' | 'pixelY'>;

interface PickTargets extends PickTextures {
  readonly width: number;
  readonly height: number;
  frame?: PickFrameUpdate;
  /** Null marks a complete render that can answer any pixel in this frame. */
  pixel?: PickPixel | null;
}

interface PickFrameUpdate {
  readonly frameGeneration: number;
  readonly items: readonly SceneRenderItem[];
  readonly projection: Matrix4 | undefined;
}

type PickTarget = Omit<ScenePickResult, 'clientX' | 'clientY' | 'worldPosition'>;
type PickDecoder = (id: number) => PickTarget | undefined;

interface PreparedPickFrame {
  readonly inverseViewProjection: Matrix4;
  readonly frame: PickFrameUpdate;
  readonly resources: PickResources;
  readonly decodeTarget: PickDecoder;
  readonly targets: PickTargets;
}

interface PickRendererOptions {
  readonly drawPickItems: (
    pass: gpu.SceneGPURenderPass,
    items: readonly SceneRenderItem[],
    pipelines: PickPipelines
  ) => void;
  readonly getDepthView: () => gpu.SceneGPUTextureView | null;
}

export class PickRenderer {
  #resources?: PickResources;
  #frame?: PickFrameUpdate;
  #targets?: PickTargets;
  readonly #load = new DeferredModuleLoad();
  #pipelines?: PickPipelines;
  #decodeTarget?: PickDecoder | null;
  readonly #options: PickRendererOptions;

  constructor(options: PickRendererOptions) {
    this.#options = options;
  }

  initialize(canvas: HTMLCanvasElement, device: gpu.SceneGeometryDevice | undefined): void {
    this.disconnect();
    if (device?.createBuffer) this.#resources = { canvas, device, readback: new PickReadback(device) };
  }

  disconnect(): void {
    this.invalidateSize();
    this.#resources?.readback.dispose();
    this.#resources = undefined;
    this.#load.reset();
    this.#pipelines = undefined;
  }

  invalidateSize(): void {
    this.#destroyTargets();
    this.#frame = undefined;
    this.#decodeTarget = undefined;
  }

  updateFrame(update: PickFrameUpdate): void {
    const previous = this.#frame;
    if (
      previous?.frameGeneration === update.frameGeneration &&
      previous.items === update.items &&
      previous.projection === update.projection
    )
      return;
    this.#frame = update;
    this.#decodeTarget = undefined;
  }

  async pick(request: ScenePickRequest): Promise<ScenePickResult | null> {
    for (let attempt = 0; attempt < PICK_ATTEMPTS; attempt += 1) {
      const result = await this.#pickFrame(request);
      if (result !== PICK_FRAME_CHANGED) return result;
    }
    throw new DOMException('The scene changed while picking.', 'AbortError');
  }

  async #pickFrame(request: ScenePickRequest): Promise<ScenePickResult | null | typeof PICK_FRAME_CHANGED> {
    const prepared = this.#preparePickFrame(request);
    if (!prepared) return null;
    try {
      await this.#loadPipelines();
      const pipelines = this.#pipelines;
      if (!pipelines || !this.#resourcesAreCurrent(prepared)) return null;
      if (prepared.frame.frameGeneration !== this.#frame?.frameGeneration) return PICK_FRAME_CHANGED;
      const hit = await this.#submitReadback(request, prepared, pipelines);
      // The submitted command owns its target table until the underlying resources change.
      if (!hit || !this.#resourcesAreCurrent(prepared)) return null;
      return { ...hit.target, clientX: request.clientX, clientY: request.clientY, worldPosition: hit.worldPosition };
    } catch (error) {
      if (!this.#resourcesAreCurrent(prepared)) return null;
      throw error;
    }
  }

  #preparePickFrame(request: ScenePickRequest): PreparedPickFrame | undefined {
    const resources = this.#resources;
    const frame = this.#frame;
    if (!resources || !frame?.projection || request.canvas !== resources.canvas) return undefined;
    const { width, height } = resources.canvas;
    if (pixelOutside(request, width, height)) return undefined;
    if (this.#decodeTarget === undefined) this.#decodeTarget = createPickDecoder(frame.items);
    const decodeTarget = this.#decodeTarget;
    if (!decodeTarget) return undefined;
    const inverseViewProjection = invertPreciseMat4(frame.projection);
    if (!inverseViewProjection) return undefined;
    const targets = this.#getTargets({ device: resources.device, width, height });
    return { inverseViewProjection, resources, frame, decodeTarget, targets };
  }

  #submitReadback(request: ScenePickRequest, prepared: PreparedPickFrame, pipelines: PickPipelines) {
    const {
      inverseViewProjection,
      frame,
      resources: { device, readback },
      decodeTarget,
      targets
    } = prepared;
    const encoder = device.createCommandEncoder();
    const renderedPixel = this.#renderPickPass({ encoder, pipelines, prepared, request });
    const result = readback.copy({
      encoder,
      frame: { decodeTarget, inverseViewProjection },
      pixel: { x: request.pixelX, y: request.pixelY },
      size: targets,
      textures: targets
    });
    device.queue.submit([encoder.finish()]);
    if (renderedPixel !== undefined) {
      targets.frame = frame;
      targets.pixel = renderedPixel;
    }
    return result;
  }

  #renderPickPass(options: {
    readonly encoder: gpu.SceneGPUCommandEncoder;
    readonly pipelines: PickPipelines;
    readonly prepared: PreparedPickFrame;
    readonly request: ScenePickRequest;
  }): PickPixel | null | undefined {
    const {
      encoder,
      pipelines,
      prepared: { frame, targets },
      request
    } = options;
    const previous = targets.frame === frame ? targets.pixel : undefined;
    if (previous === null || (previous?.pixelX === request.pixelX && previous.pixelY === request.pixelY))
      return undefined;
    const depthView = this.#options.getDepthView();
    const pass = encoder.beginRenderPass(
      createRenderPassDescriptor(
        clearColorPair(targets.id.createView(), targets.depth.createView()),
        createDepthAttachment(depthView, 'clear', 'discard')
      )
    );
    let rendered: PickPixel | null = null;
    if (!previous && pass.setScissorRect) {
      pass.setScissorRect(request.pixelX, request.pixelY, 1, 1);
      rendered = request;
    }
    this.#options.drawPickItems(pass, frame.items, pipelines);
    pass.end();
    return rendered;
  }

  #resourcesAreCurrent({ resources, targets }: PreparedPickFrame): boolean {
    return (
      resources === this.#resources &&
      targets === this.#targets &&
      targets.width === resources.canvas.width &&
      targets.height === resources.canvas.height
    );
  }

  #getTargets(size: Parameters<typeof createFrameTexture>[0]): PickTargets {
    const previous = this.#targets;
    if (previous?.width === size.width && previous.height === size.height) return previous;
    this.#destroyTargets();
    return (this.#targets = withResourceRollback(track => {
      const id = createFrameTexture(size, 'rgba8uint', TEXTURE_USAGE.COPY_SRC);
      track({ destroy: () => id.destroy?.() });
      const depth = createFrameTexture(size, 'r32float', TEXTURE_USAGE.COPY_SRC);
      return { id, depth, width: size.width, height: size.height };
    }));
  }

  #destroyTargets(): void {
    this.#targets?.depth.destroy?.();
    this.#targets?.id.destroy?.();
    this.#targets = undefined;
  }

  async #loadPipelines(): Promise<void> {
    const device = this.#resources?.device;
    if (!device || this.#pipelines) return;
    await this.#load.start(
      () => import('./pipelines.js'),
      ({ createPickPipelines }) => {
        this.#pipelines = createPickPipelines(device);
      }
    );
  }
}

function pixelOutside({ pixelX, pixelY }: PickPixel, width: number, height: number): boolean {
  return pixelX < 0 || pixelY < 0 || pixelX >= width || pixelY >= height;
}

function createPickDecoder(items: readonly SceneRenderItem[]): PickDecoder | null {
  const ranges: RangeMapEntry<SceneRenderItem>[] = [];
  forEachPickRange(items, (item, firstId, count) => {
    if (count > 0) ranges.push({ end: firstId + count, start: firstId, value: item });
  });
  if (!ranges.length) return null;
  const targets = new RangeMap(ranges);
  return id => {
    const range = targets.get(id);
    if (!range) return undefined;
    const { value: item } = range;
    const instanceIndex = id - range.start;
    const featureId = resolveSceneFeatureId(item.featureIds, instanceIndex);
    return {
      ...(featureId === undefined ? {} : { featureId }),
      instanceIndex,
      layer: item.layer,
      target: decodePickItem(item, instanceIndex)
    };
  };
}

export function decodePickItem(item: SceneRenderItem, index: number): ScenePickTarget {
  if (item.type === 'mesh' && item.data.heightfield) return Object.freeze({ kind: 'surface' });
  if (item.type === 'marker' || item.type === 'mesh') return Object.freeze({ index, kind: 'instance' });
  if (item.type === 'label' || item.type === 'point') return Object.freeze({ index, kind: item.type });
  if (item.type === 'triangle') {
    const vertexIndices: [number, number, number] = [index * 3, index * 3 + 1, index * 3 + 2];
    return Object.freeze({ index, kind: 'triangle', vertexIndices: Object.freeze(vertexIndices) });
  }
  const vertexIndices: [number, number] = [
    lineSegmentStart(index, item.topology),
    lineSegmentEnd(index, item.data.count, item.topology)
  ];
  return Object.freeze({ index, kind: 'segment', vertexIndices: Object.freeze(vertexIndices) });
}
