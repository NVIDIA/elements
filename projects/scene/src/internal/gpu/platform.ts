// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export interface SceneGPUAdapter {
  requestDevice(): Promise<SceneGPUDevice>;
}

export interface SceneGPUCanvasContext {
  configure(configuration: {
    device: SceneGPUDevice;
    format: string;
    alphaMode: 'premultiplied';
    colorSpace?: 'srgb';
    viewFormats?: readonly string[];
  }): void;
  unconfigure(): void;
  getCurrentTexture(): SceneGPUTexture;
}

/**
 * Nominal resource handles deliberately carry no runtime fields. The optional
 * symbol keys make unlike WebGPU resources incompatible in TypeScript while
 * preserving native object identity and keeping lightweight test fakes simple.
 */
declare const sceneGpuResourceKind: unique symbol;

type SceneGPUResource<Kind extends string> = { readonly [sceneGpuResourceKind]?: Kind };

export type SceneGPUShaderModule = SceneGPUResource<'shader-module'>;
export type SceneGPUTextureView = SceneGPUResource<'texture-view'> & Readonly<Record<string, unknown>>;
export type SceneGPUBindGroupLayout = SceneGPUResource<'bind-group-layout'>;
type SceneGPUCommandBuffer = SceneGPUResource<'command-buffer'>;

type ExtensibleGPUDescriptor<Fields> = Readonly<Fields> & Readonly<Record<string, unknown>>;

export type SceneGPUShaderModuleDescriptor = ExtensibleGPUDescriptor<Pick<GPUShaderModuleDescriptor, 'code'>>;

export interface SceneGPUVertexBufferLayout {
  readonly stepMode?: 'vertex' | 'instance';
  readonly arrayStride: number;
  readonly attributes: readonly { readonly format: string; readonly offset: number; readonly shaderLocation: number }[];
}

export interface SceneGPUColorTargetState {
  readonly blend?: object;
  readonly format: string;
  readonly writeMask?: number;
}

interface SceneGPUProgrammableStage {
  readonly entryPoint: string;
  readonly module: SceneGPUShaderModule;
}

export interface SceneGPURenderPipelineDescriptor {
  readonly depthStencil?: {
    readonly depthCompare: 'always' | 'less' | 'less-equal';
    readonly depthWriteEnabled: boolean;
    readonly format: string;
    readonly depthBias?: number;
    readonly depthBiasClamp?: number;
    readonly depthBiasSlopeScale?: number;
  };
  readonly fragment?: SceneGPUProgrammableStage & { readonly targets: readonly SceneGPUColorTargetState[] };
  readonly layout: 'auto';
  readonly primitive?: {
    readonly cullMode?: 'back' | 'none';
    readonly frontFace?: 'ccw';
    readonly topology: 'line-list' | 'triangle-list';
  };
  readonly vertex: SceneGPUProgrammableStage & { readonly buffers?: readonly SceneGPUVertexBufferLayout[] };
}

export type SceneGPUBufferDescriptor = ExtensibleGPUDescriptor<Pick<GPUBufferDescriptor, 'size' | 'usage'>>;

export type SceneGPUComputePipelineDescriptor = ExtensibleGPUDescriptor<{
  readonly compute: SceneGPUProgrammableStage;
  readonly layout: 'auto';
}>;

type SceneGPUQuerySetDescriptor = Readonly<Pick<GPUQuerySetDescriptor, 'count' | 'type'>>;

export type SceneGPUSamplerDescriptor = ExtensibleGPUDescriptor<Pick<GPUSamplerDescriptor, 'magFilter' | 'minFilter'>>;

export interface SceneGPUTextureDescriptor {
  readonly format?: string;
  readonly size?:
    | readonly [width: number, height: number]
    | { readonly depthOrArrayLayers?: number; readonly height: number; readonly width: number };
  readonly usage?: number;
  readonly [property: string]: unknown;
}

export interface SceneGPUBindGroupDescriptor {
  readonly entries: readonly {
    readonly binding: number;
    readonly resource: SceneGPUBindGroupResource;
  }[];
  readonly layout: SceneGPUBindGroupLayout;
  readonly [property: string]: unknown;
}

type SceneGPUBindGroupResource =
  | SceneGPUSampler
  | SceneGPUTextureView
  | { readonly buffer: SceneGPUBuffer; readonly offset?: number; readonly size?: number };

type SceneGPUColor = Readonly<GPUColorDict>;

interface SceneGPURenderPassColorAttachment {
  readonly clearValue?: SceneGPUColor;
  readonly loadOp: GPULoadOp;
  readonly storeOp: GPUStoreOp;
  readonly view: SceneGPUTextureView;
}

interface SceneGPURenderPassDepthStencilAttachment {
  readonly depthClearValue?: number;
  readonly depthLoadOp: GPULoadOp;
  readonly depthStoreOp: GPUStoreOp;
  readonly view: SceneGPUTextureView;
}

export interface SceneGPURenderPassDescriptor {
  readonly colorAttachments: readonly (SceneGPURenderPassColorAttachment | null)[];
  readonly depthStencilAttachment?: SceneGPURenderPassDepthStencilAttachment;
  readonly occlusionQuerySet?: SceneGPUQuerySet;
}

export interface SceneGPUCommandEncoder {
  beginComputePass?(): SceneGPUComputePass;
  beginRenderPass(descriptor: SceneGPURenderPassDescriptor): SceneGPURenderPass;
  copyBufferToBuffer?(
    source: SceneGPUBuffer,
    sourceOffset: number,
    destination: SceneGPUBuffer,
    destinationOffset: number,
    size: number
  ): void;
  copyTextureToBuffer?(
    source: { texture: SceneGPUTexture; origin: { x: number; y: number; z?: number } },
    destination: { buffer: SceneGPUBuffer; bytesPerRow: number; offset?: number },
    copySize: { width: number; height: number; depthOrArrayLayers?: number }
  ): void;
  resolveQuerySet?(
    querySet: SceneGPUQuerySet,
    firstQuery: number,
    queryCount: number,
    destination: SceneGPUBuffer,
    destinationOffset: number
  ): void;
  finish(): SceneGPUCommandBuffer;
}

export type SceneGPUBindGroup = SceneGPUResource<'bind-group'>;
export type SceneGPUSampler = SceneGPUResource<'sampler'>;

export interface SceneGPUBuffer {
  destroy(): void;
  getMappedRange?(): ArrayBuffer;
  mapAsync?(mode: number, offset?: number, size?: number): Promise<void>;
  unmap?(): void;
}

export interface SceneGPUQuerySet {
  destroy?(): void;
}

interface SceneGPUPipeline {
  getBindGroupLayout(index: number): SceneGPUBindGroupLayout;
}

export type SceneGPUComputePipeline = SceneGPUPipeline;
export type SceneGPURenderPipeline = SceneGPUPipeline;

export interface SceneGPUComputePass {
  dispatchWorkgroups(x: number, y?: number, z?: number): void;
  end(): void;
  setBindGroup(index: number, bindGroup: SceneGPUBindGroup): void;
  setPipeline(pipeline: SceneGPUComputePipeline): void;
}

export interface SceneGPUDevice {
  readonly lost: Promise<SceneGPUDeviceLostInfo>;
  readonly limits?: SceneGPUSupportedLimits;
  readonly queue: SceneGPUQueue;
  createBindGroup?(descriptor: SceneGPUBindGroupDescriptor): SceneGPUBindGroup;
  createBuffer?(descriptor: SceneGPUBufferDescriptor): SceneGPUBuffer;
  createCommandEncoder(): SceneGPUCommandEncoder;
  createComputePipeline?(descriptor: SceneGPUComputePipelineDescriptor): SceneGPUComputePipeline;
  createRenderPipeline?(descriptor: SceneGPURenderPipelineDescriptor): SceneGPURenderPipeline;
  createQuerySet?(descriptor: SceneGPUQuerySetDescriptor): SceneGPUQuerySet;
  createSampler?(descriptor?: SceneGPUSamplerDescriptor): SceneGPUSampler;
  createShaderModule?(descriptor: SceneGPUShaderModuleDescriptor): SceneGPUShaderModule;
  createTexture?(descriptor: SceneGPUTextureDescriptor): SceneGPUTexture;
  destroy(): void;
  pushErrorScope?(filter: 'validation'): void;
  popErrorScope?(): Promise<unknown>;
}

type SceneGPUSupportedLimits = Readonly<
  Partial<
    Pick<
      GPUSupportedLimits,
      | 'maxBufferSize'
      | 'maxComputeWorkgroupsPerDimension'
      | 'maxStorageBufferBindingSize'
      | 'minStorageBufferOffsetAlignment'
    >
  >
>;

export interface SceneGPUDeviceLostInfo {
  readonly message?: string;
  readonly reason?: string;
}

export interface SceneGPUQueue {
  onSubmittedWorkDone?(): Promise<void>;
  submit(commandBuffers: readonly SceneGPUCommandBuffer[]): void;
  copyExternalImageToTexture?(
    source: { source: ImageBitmap },
    destination: { texture: SceneGPUTexture },
    copySize: { width: number; height: number }
  ): void;
  writeBuffer?(buffer: SceneGPUBuffer, bufferOffset: number, data: ArrayBufferView): void;
  writeTexture?(
    destination: { texture: SceneGPUTexture },
    data: ArrayBufferView,
    layout: { bytesPerRow: number },
    size: { width: number; height: number }
  ): void;
}

type DeviceMethods<Keys extends keyof SceneGPUDevice> = Required<Pick<SceneGPUDevice, Keys>>;

/** Required operations for allocating and populating GPU buffers. */
export type SceneGPUBufferUploadDevice = DeviceMethods<'createBuffer'> & {
  readonly queue: Required<Pick<SceneGPUQueue, 'writeBuffer'>>;
};

/** Required operations for creating render pipelines. */
export type SceneGPURenderPipelineDevice = SceneGPUDevice &
  DeviceMethods<'createRenderPipeline' | 'createShaderModule'>;

/** Required operations for compute-backed scene features. */
export type SceneGPUComputeDevice = SceneGPUDevice &
  SceneGPUBufferUploadDevice &
  DeviceMethods<'createBindGroup' | 'createComputePipeline' | 'createShaderModule'>;

/** Narrows a device to the operations shared by Scene's compute-backed features. */
export function supportsSceneGPUCompute(device: SceneGPUDevice): device is SceneGPUComputeDevice {
  return (
    typeof device.createBindGroup === 'function' &&
    typeof device.createBuffer === 'function' &&
    typeof device.createComputePipeline === 'function' &&
    typeof device.createShaderModule === 'function' &&
    typeof device.queue.writeBuffer === 'function'
  );
}

/** Required base-rendering operations that Scene checks once while it initializes a device. */
export type SceneGeometryDevice = SceneGPURenderPipelineDevice &
  SceneGPUBufferUploadDevice &
  DeviceMethods<'createBindGroup' | 'createTexture'>;

/** Narrows a device to the operations required by Scene's lazily loaded geometry renderer. */
export function supportsSceneGeometryRendering(device: SceneGPUDevice): device is SceneGeometryDevice {
  return (
    typeof device.createBindGroup === 'function' &&
    typeof device.createBuffer === 'function' &&
    typeof device.createRenderPipeline === 'function' &&
    typeof device.createShaderModule === 'function' &&
    typeof device.createTexture === 'function' &&
    typeof device.queue.writeBuffer === 'function'
  );
}

export interface SceneGPURenderPass {
  beginOcclusionQuery?(queryIndex: number): void;
  draw?(vertexCount: number, instanceCount?: number): void;
  drawIndexed?(indexCount: number, instanceCount?: number): void;
  drawIndexedIndirect?(indirectBuffer: SceneGPUBuffer, indirectOffset: number): void;
  endOcclusionQuery?(): void;
  end(): void;
  setBindGroup?(index: number, bindGroup: SceneGPUBindGroup): void;
  setIndexBuffer?(buffer: SceneGPUBuffer, indexFormat: 'uint32'): void;
  setPipeline?(pipeline: SceneGPURenderPipeline): void;
  setScissorRect?(x: number, y: number, width: number, height: number): void;
  setVertexBuffer?(slot: number, buffer: SceneGPUBuffer): void;
}

type RenderPassMethods<Keys extends keyof SceneGPURenderPass> = Required<Pick<SceneGPURenderPass, Keys>>;

/** Render-pass operations shared by non-indexed Scene draw paths. */
export type SceneGPUDrawPass = SceneGPURenderPass & RenderPassMethods<'draw' | 'setBindGroup' | 'setPipeline'>;

/** Narrows a render pass to the operations required by non-indexed Scene draws. */
export function supportsSceneGPUDrawPass(pass: SceneGPURenderPass): pass is SceneGPUDrawPass {
  return (
    typeof pass.draw === 'function' && typeof pass.setBindGroup === 'function' && typeof pass.setPipeline === 'function'
  );
}

export type SceneGPUIndexedDrawPass = SceneGPUDrawPass &
  RenderPassMethods<'drawIndexed' | 'setIndexBuffer' | 'setVertexBuffer'>;

export function supportsSceneGPUIndexedDrawPass(pass: SceneGPURenderPass): pass is SceneGPUIndexedDrawPass {
  return (
    supportsSceneGPUDrawPass(pass) &&
    typeof pass.drawIndexed === 'function' &&
    typeof pass.setIndexBuffer === 'function' &&
    typeof pass.setVertexBuffer === 'function'
  );
}

export interface SceneGPUTexture {
  /** A texture produces a typed view suitable for attachments and bindings. */
  createView(descriptor?: { format?: string }): SceneGPUTextureView;
  destroy?(): void;
}

export interface ScenePlatform {
  requestAdapter(): Promise<SceneGPUAdapter | null>;
  getPreferredCanvasFormat(): string;
  getCanvasContext(canvas: HTMLCanvasElement): SceneGPUCanvasContext | null;
  createMutationObserver(callback: MutationCallback): MutationObserver;
  createResizeObserver(callback: ResizeObserverCallback): ResizeObserver;
  requestAnimationFrame(callback: FrameRequestCallback): number;
  cancelAnimationFrame(handle: number): void;
  getComputedStyle(element: Element): CSSStyleDeclaration;
  getDevicePixelRatio(): number;
  now(): number;
  captureImageBitmap(source: ImageBitmap): Promise<ImageBitmap>;
  /** Yields open-ended CPU preparation so rendering and input can proceed. */
  yieldForPreparation(): Promise<void>;
}

export const scenePlatform: ScenePlatform = {
  requestAdapter: requestPlatformAdapter,
  getPreferredCanvasFormat: getPlatformCanvasFormat,
  getCanvasContext: getPlatformCanvasContext,
  createMutationObserver: callback => new MutationObserver(callback),
  createResizeObserver: callback => new ResizeObserver(callback),
  requestAnimationFrame: callback => globalThis.requestAnimationFrame(callback),
  cancelAnimationFrame: handle => globalThis.cancelAnimationFrame(handle),
  getComputedStyle: element => globalThis.getComputedStyle(element),
  getDevicePixelRatio: () => globalThis.devicePixelRatio,
  now: () => performance.now(),
  captureImageBitmap: source => globalThis.createImageBitmap(source),
  yieldForPreparation
};

let preparationChannel: MessageChannel | undefined;
const preparationYields: Array<() => void> = [];

function yieldForPreparation(): Promise<void> {
  const scheduler: unknown = Reflect.get(globalThis, 'scheduler');
  if (isObject(scheduler)) {
    const yieldMethod = getPlatformMethod(scheduler, 'yield');
    if (yieldMethod) {
      return Promise.resolve(Reflect.apply(yieldMethod, scheduler, [])).then(() => undefined);
    }
  }
  if (typeof globalThis.MessageChannel === 'function') return yieldWithMessageChannel();
  return new Promise(resolve => globalThis.setTimeout(resolve, 0));
}

function yieldWithMessageChannel(): Promise<void> {
  const channel = (preparationChannel ??= createPreparationChannel());
  return new Promise(resolve => {
    preparationYields.push(resolve);
    channel.port2.postMessage(undefined);
  });
}

function createPreparationChannel(): MessageChannel {
  const channel = new globalThis.MessageChannel();
  channel.port1.onmessage = () => preparationYields.shift()?.();
  return channel;
}

/** Returns the sRGB render-target view compatible with a preferred canvas format. */
export function getSrgbCanvasViewFormat(format: string): 'bgra8unorm-srgb' | 'rgba8unorm-srgb' {
  if (format === 'bgra8unorm' || format === 'rgba8unorm') {
    return `${format}-srgb`;
  }
  throw new TypeError(`Unsupported WebGPU canvas format: ${format}`);
}

async function requestPlatformAdapter(): Promise<SceneGPUAdapter | null> {
  const gpu = getNavigatorGPU();
  if (!gpu) {
    return null;
  }

  const adapter: unknown = await Reflect.apply(gpu.requestAdapter, gpu.target, []);
  if (!isObject(adapter)) {
    return null;
  }

  const requestDevice = getPlatformMethod(adapter, 'requestDevice');
  if (!requestDevice) {
    return null;
  }

  return {
    async requestDevice() {
      const device: unknown = await Reflect.apply(requestDevice, adapter, []);
      if (!isSceneGPUDevice(device)) {
        throw new TypeError('The WebGPU adapter returned an invalid device.');
      }
      return device;
    }
  };
}

function getPlatformCanvasFormat(): string {
  const gpu = getNavigatorGPU();
  if (!gpu) {
    throw new DOMException('WebGPU is unavailable.', 'NotSupportedError');
  }
  const format: unknown = Reflect.apply(gpu.getPreferredCanvasFormat, gpu.target, []);
  if (typeof format !== 'string') {
    throw new TypeError('WebGPU returned an invalid preferred canvas format.');
  }
  return format;
}

function getPlatformCanvasContext(canvas: HTMLCanvasElement): SceneGPUCanvasContext | null {
  const context = canvas.getContext('webgpu');
  return isSceneGPUCanvasContext(context) ? context : null;
}

function getNavigatorGPU(): {
  target: object;
  requestAdapter: PlatformMethod;
  getPreferredCanvasFormat: PlatformMethod;
} | null {
  const gpu: unknown = Reflect.get(navigator, 'gpu');
  if (!isObject(gpu)) {
    return null;
  }

  const requestAdapter = getPlatformMethod(gpu, 'requestAdapter');
  const getPreferredCanvasFormat = getPlatformMethod(gpu, 'getPreferredCanvasFormat');
  return requestAdapter && getPreferredCanvasFormat ? { target: gpu, requestAdapter, getPreferredCanvasFormat } : null;
}

type PlatformMethod = (this: object) => unknown;

function getPlatformMethod(target: object, key: string): PlatformMethod | undefined {
  const method: unknown = Reflect.get(target, key);
  return isPlatformMethod(method) ? method : undefined;
}

function isPlatformMethod(value: unknown): value is PlatformMethod {
  return typeof value === 'function';
}

function isSceneGPUCanvasContext(value: unknown): value is SceneGPUCanvasContext {
  return (
    isObject(value) &&
    typeof Reflect.get(value, 'configure') === 'function' &&
    typeof Reflect.get(value, 'unconfigure') === 'function' &&
    typeof Reflect.get(value, 'getCurrentTexture') === 'function'
  );
}

function isSceneGPUDevice(value: unknown): value is SceneGPUDevice {
  if (!isObject(value)) {
    return false;
  }
  const queue: unknown = Reflect.get(value, 'queue');
  return (
    isObject(queue) &&
    typeof Reflect.get(queue, 'submit') === 'function' &&
    Reflect.get(value, 'lost') instanceof Promise &&
    typeof Reflect.get(value, 'createCommandEncoder') === 'function' &&
    typeof Reflect.get(value, 'destroy') === 'function'
  );
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
