// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

// Keep usage flags available to test devices and SSR without accessing browser globals.
export const BUFFER_USAGE = {
  MAP_READ: 0x01,
  COPY_DST: 0x08,
  INDEX: 0x10,
  VERTEX: 0x20,
  UNIFORM: 0x40,
  STORAGE: 0x80,
  INDIRECT: 0x100
};

export const TEXTURE_USAGE = { COPY_SRC: 0x01, COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 };

export interface SceneGPUAdapter {
  requestDevice(): Promise<SceneGPUDevice>;
}

export interface SceneGPUCanvasContext extends Pick<GPUCanvasContext, 'unconfigure'> {
  configure(configuration: {
    device: SceneGPUDevice;
    format: string;
    alphaMode: 'premultiplied';
    colorSpace?: 'srgb';
    viewFormats?: readonly string[];
  }): void;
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

export type SceneGPUVertexBufferLayout = Readonly<Pick<GPUVertexBufferLayout, 'stepMode' | 'arrayStride'>> & {
  readonly attributes: readonly Readonly<GPUVertexAttribute>[];
};

export type SceneGPUColorTargetState = Readonly<Pick<GPUColorTargetState, 'blend' | 'writeMask'>> & {
  readonly format: string;
};

interface SceneGPUProgrammableStage {
  readonly entryPoint: string;
  readonly module: SceneGPUShaderModule;
}

export interface SceneGPURenderPipelineDescriptor {
  readonly depthStencil?: Readonly<
    Required<Pick<GPUDepthStencilState, 'depthCompare' | 'depthWriteEnabled' | 'format'>> &
      Pick<GPUDepthStencilState, 'depthBias' | 'depthBiasClamp' | 'depthBiasSlopeScale'>
  >;
  readonly fragment?: SceneGPUProgrammableStage & { readonly targets: readonly SceneGPUColorTargetState[] };
  readonly layout: GPUAutoLayoutMode;
  readonly primitive?: Readonly<
    Required<Pick<GPUPrimitiveState, 'topology'>> & Pick<GPUPrimitiveState, 'cullMode' | 'frontFace'>
  >;
  readonly vertex: SceneGPUProgrammableStage & { readonly buffers?: readonly SceneGPUVertexBufferLayout[] };
}

export type SceneGPUBufferDescriptor = ExtensibleGPUDescriptor<Pick<GPUBufferDescriptor, 'size' | 'usage'>>;

export type SceneGPUComputePipelineDescriptor = ExtensibleGPUDescriptor<{
  readonly compute: SceneGPUProgrammableStage;
  readonly layout: GPUAutoLayoutMode;
}>;

type SceneGPUQuerySetDescriptor = Readonly<Pick<GPUQuerySetDescriptor, 'count' | 'type'>>;

export type SceneGPUSamplerDescriptor = ExtensibleGPUDescriptor<Pick<GPUSamplerDescriptor, 'magFilter' | 'minFilter'>>;

type SceneGPUImageExtent = Required<Pick<GPUExtent3DDict, 'width' | 'height'>>;
type SceneGPUVolumeExtent = SceneGPUImageExtent & Pick<GPUExtent3DDict, 'depthOrArrayLayers'>;
type SceneGPUTextureTarget = { texture: SceneGPUTexture };
type SceneGPUImageLayout = Required<Pick<GPUTexelCopyBufferLayout, 'bytesPerRow'>>;

export interface SceneGPUTextureDescriptor {
  readonly format?: string;
  readonly size?: readonly [width: number, height: number] | Readonly<SceneGPUVolumeExtent>;
  readonly usage?: GPUTextureDescriptor['usage'];
  readonly [property: string]: unknown;
}

export interface SceneGPUBindGroupDescriptor {
  readonly entries: readonly Readonly<Pick<GPUBindGroupEntry, 'binding'> & { resource: SceneGPUBindGroupResource }>[];
  readonly layout: SceneGPUBindGroupLayout;
  readonly [property: string]: unknown;
}

type SceneGPUBindGroupResource =
  | SceneGPUSampler
  | SceneGPUTextureView
  | Readonly<Pick<GPUBufferBinding, 'offset' | 'size'> & { buffer: SceneGPUBuffer }>;

type SceneGPURenderPassColorAttachment = Readonly<Pick<GPURenderPassColorAttachment, 'loadOp' | 'storeOp'>> & {
  readonly clearValue?: Readonly<GPUColorDict>;
  readonly view: SceneGPUTextureView;
};

type SceneGPURenderPassDepthStencilAttachment = Readonly<
  Required<Pick<GPURenderPassDepthStencilAttachment, 'depthLoadOp' | 'depthStoreOp'>> &
    Pick<GPURenderPassDepthStencilAttachment, 'depthClearValue'>
> & { readonly view: SceneGPUTextureView };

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
    source: SceneGPUTextureTarget & { origin: { x: number; y: number; z?: number } },
    destination: SceneGPUImageLayout & { buffer: SceneGPUBuffer; offset?: GPUTexelCopyBufferLayout['offset'] },
    copySize: SceneGPUVolumeExtent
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

export type SceneGPUBuffer = Pick<GPUBuffer, 'destroy'> &
  Partial<Pick<GPUBuffer, 'getMappedRange' | 'mapAsync' | 'unmap'>>;

export type SceneGPUQuerySet = Partial<Pick<GPUQuerySet, 'destroy'>>;

interface SceneGPUPipeline {
  getBindGroupLayout(index: number): SceneGPUBindGroupLayout;
}

export type SceneGPUComputePipeline = SceneGPUPipeline;
export type SceneGPURenderPipeline = SceneGPUPipeline;

interface SceneGPUPassBindings {
  setBindGroup(index: number, bindGroup: SceneGPUBindGroup): void;
  setPipeline(pipeline: SceneGPUPipeline): void;
}

export type SceneGPUComputePass = Pick<GPUComputePassEncoder, 'dispatchWorkgroups' | 'end'> & SceneGPUPassBindings;

export interface SceneGPUDevice extends Pick<GPUDevice, 'destroy'> {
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
  pushErrorScope?(filter: 'validation'): void;
  popErrorScope?(): Promise<unknown>;
}

type SceneLimit =
  | 'maxBufferSize'
  | 'maxComputeWorkgroupsPerDimension'
  | 'maxStorageBufferBindingSize'
  | 'minStorageBufferOffsetAlignment';
type SceneGPUSupportedLimits = Partial<Pick<GPUSupportedLimits, SceneLimit>>;

export type SceneGPUDeviceLostInfo = Readonly<Partial<Record<'message' | 'reason', string>>>;

export interface SceneGPUQueue extends Partial<Pick<GPUQueue, 'onSubmittedWorkDone'>> {
  submit(commandBuffers: readonly SceneGPUCommandBuffer[]): void;
  copyExternalImageToTexture?(
    source: { source: ImageBitmap },
    destination: SceneGPUTextureTarget,
    copySize: SceneGPUImageExtent
  ): void;
  writeBuffer?(buffer: SceneGPUBuffer, bufferOffset: number, data: ArrayBufferView): void;
  writeTexture?(
    destination: SceneGPUTextureTarget,
    data: ArrayBufferView,
    layout: SceneGPUImageLayout,
    size: SceneGPUImageExtent
  ): void;
}

type WithMethods<Shape, Keys extends keyof Shape> = Shape & Required<Pick<Shape, Keys>>;
type UploadQueue<Operation extends keyof SceneGPUQueue> = { readonly queue: Required<Pick<SceneGPUQueue, Operation>> };

/** Required operations for allocating and populating GPU buffers. */
export type SceneGPUBufferUploadDevice = Required<Pick<SceneGPUDevice, 'createBuffer'>> & UploadQueue<'writeBuffer'>;

/** Required operations for creating render pipelines. */
export type SceneGPURenderPipelineDevice = WithMethods<SceneGPUDevice, 'createRenderPipeline' | 'createShaderModule'>;

/** Required operations for compute-backed scene features. */
export type SceneGPUComputeDevice = WithMethods<
  SceneGPUDevice,
  'createBindGroup' | 'createComputePipeline' | 'createShaderModule'
> &
  SceneGPUBufferUploadDevice;

/** Narrows a device to the operations shared by Scene's compute-backed features. */
export function supportsSceneGPUCompute(device: SceneGPUDevice): device is SceneGPUComputeDevice {
  return (
    hasMethods(device, 'createBindGroup', 'createBuffer', 'createComputePipeline', 'createShaderModule') &&
    typeof device.queue.writeBuffer === 'function'
  );
}

export function createComputePipeline(device: SceneGPUComputeDevice, code: string): SceneGPUComputePipeline {
  return device.createComputePipeline({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code }), entryPoint: 'main' }
  });
}

export function bindComputeBuffers(
  device: SceneGPUComputeDevice,
  layout: SceneGPUBindGroupLayout,
  buffers: readonly SceneGPUBuffer[]
): SceneGPUBindGroup {
  return device.createBindGroup({
    layout,
    entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } }))
  });
}

interface PendingComputeState {
  readonly bindGroup: SceneGPUBindGroup;
  pending: number;
}

interface ComputeBatchOptions<State> {
  readonly workgroupSize: number;
  readonly maxWorkgroups: number;
  readonly prepare?: (state: State) => number;
}

/** Encodes pending 2D dispatches in one pass, opening it only when a state has work. */
export class PendingComputeBatch<State extends PendingComputeState> {
  readonly pipeline: SceneGPUComputePipeline;
  readonly #options: ComputeBatchOptions<State>;

  constructor(device: SceneGPUComputeDevice, code: string, options: ComputeBatchOptions<State>) {
    this.pipeline = createComputePipeline(device, code);
    this.#options = options;
  }

  encode(encoder: SceneGPUCommandEncoder, states: Iterable<State>): void {
    if (!encoder.beginComputePass) return;
    const { maxWorkgroups, prepare, workgroupSize } = this.#options;
    let pass: SceneGPUComputePass | undefined;
    for (const state of states) {
      if (!state.pending) continue;
      const count = prepare ? prepare(state) : state.pending;
      pass ??= encoder.beginComputePass();
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, state.bindGroup);
      const groups = Math.ceil(count / workgroupSize);
      const width = Math.min(Math.ceil(Math.sqrt(groups)), maxWorkgroups);
      pass.dispatchWorkgroups(width, Math.ceil(groups / width));
      state.pending = 0;
    }
    pass?.end();
  }
}

export type SceneRenderTargetDevice = WithMethods<SceneGPURenderPipelineDevice, 'createBindGroup' | 'createTexture'>;

/** Narrows to device methods shared by texture targets and geometry rendering. */
export function supportsSceneRenderTargets(device: SceneGPUDevice): device is SceneRenderTargetDevice {
  return hasMethods(device, 'createBindGroup', 'createRenderPipeline', 'createShaderModule', 'createTexture');
}

export type SceneGeometryDevice = SceneRenderTargetDevice & SceneGPUBufferUploadDevice;

export function supportsSceneGeometryRendering(device: SceneGPUDevice): device is SceneGeometryDevice {
  return (
    supportsSceneRenderTargets(device) &&
    typeof device.createBuffer === 'function' &&
    typeof device.queue.writeBuffer === 'function'
  );
}

export type SceneTextureUploadDevice = WithMethods<SceneGeometryDevice, 'createSampler'> & UploadQueue<'writeTexture'>;

export function supportsSceneTextureUpload(device: SceneGPUDevice): device is SceneTextureUploadDevice {
  return (
    supportsSceneGeometryRendering(device) &&
    typeof device.createSampler === 'function' &&
    typeof device.queue.writeTexture === 'function'
  );
}

export type SceneGPURenderPass = Pick<GPURenderPassEncoder, 'end'> &
  Partial<SceneGPUPassBindings> &
  Partial<
    Pick<GPURenderPassEncoder, 'draw' | 'drawIndexed' | 'beginOcclusionQuery' | 'endOcclusionQuery' | 'setScissorRect'>
  > & {
    drawIndexedIndirect?(indirectBuffer: SceneGPUBuffer, indirectOffset: number): void;
    setIndexBuffer?(buffer: SceneGPUBuffer, indexFormat: 'uint32'): void;
    setVertexBuffer?(slot: number, buffer: SceneGPUBuffer): void;
  };

/** Render-pass operations shared by non-indexed Scene draw paths. */
export type SceneGPUDrawPass = WithMethods<SceneGPURenderPass, 'draw' | 'setBindGroup' | 'setPipeline'>;

/** Narrows a render pass to the operations required by non-indexed Scene draws. */
export function supportsSceneGPUDrawPass(pass: SceneGPURenderPass): pass is SceneGPUDrawPass {
  return (
    typeof pass.draw === 'function' && typeof pass.setBindGroup === 'function' && typeof pass.setPipeline === 'function'
  );
}

export type SceneGPUIndexedDrawPass = WithMethods<
  SceneGPUDrawPass,
  'drawIndexed' | 'setIndexBuffer' | 'setVertexBuffer'
>;

export function supportsSceneGPUIndexedDrawPass(pass: SceneGPURenderPass): pass is SceneGPUIndexedDrawPass {
  return (
    supportsSceneGPUDrawPass(pass) &&
    typeof pass.drawIndexed === 'function' &&
    typeof pass.setIndexBuffer === 'function' &&
    typeof pass.setVertexBuffer === 'function'
  );
}

export interface SceneGPUTexture extends Partial<Pick<GPUTexture, 'destroy'>> {
  /** A texture produces a typed view suitable for attachments and bindings. */
  createView(descriptor?: { format?: string }): SceneGPUTextureView;
}

export interface ScenePlatform extends Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> {
  requestAdapter(): Promise<SceneGPUAdapter | null>;
  getPreferredCanvasFormat(): string;
  getCanvasContext(canvas: HTMLCanvasElement): SceneGPUCanvasContext | null;
  createMutationObserver(callback: MutationCallback): MutationObserver;
  createResizeObserver(callback: ResizeObserverCallback): ResizeObserver;
  getComputedStyle(element: Element): CSSStyleDeclaration;
  getDevicePixelRatio(): number;
  now(): number;
  captureImageBitmap(source: ImageBitmap): Promise<ImageBitmap>;
  /** Yields open-ended CPU preparation so rendering and input can proceed. */
  yieldForPreparation(): Promise<void>;
}

export const scenePlatform: ScenePlatform = {
  async requestAdapter() {
    const gpu = getNavigatorGPU();
    if (!gpu) return null;
    const adapter = await gpu.requestAdapter();
    if (!hasMethods(adapter, 'requestDevice')) return null;
    return {
      async requestDevice() {
        const device = await adapter.requestDevice();
        if (!isSceneGPUDevice(device)) throw new TypeError('The WebGPU adapter returned an invalid device.');
        return device;
      }
    };
  },
  getPreferredCanvasFormat() {
    const gpu = getNavigatorGPU();
    if (!gpu) throw new DOMException('WebGPU is unavailable.', 'NotSupportedError');
    const format = gpu.getPreferredCanvasFormat();
    if (typeof format !== 'string') throw new TypeError('WebGPU returned an invalid preferred canvas format.');
    return format;
  },
  getCanvasContext(canvas) {
    const context = canvas.getContext('webgpu');
    return isSceneGPUCanvasContext(context) ? context : null;
  },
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
  if (typeof scheduler === 'object' && scheduler !== null) {
    const yieldMethod: unknown = Reflect.get(scheduler, 'yield');
    if (typeof yieldMethod === 'function')
      return Promise.resolve(Reflect.apply(yieldMethod, scheduler, [])).then(() => undefined);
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
  if (format !== 'bgra8unorm' && format !== 'rgba8unorm') {
    throw new TypeError(`Unsupported WebGPU canvas format: ${format}`);
  }
  return `${format}-srgb`;
}

function getNavigatorGPU() {
  const gpu: unknown = Reflect.get(navigator, 'gpu');
  return hasMethods(gpu, 'requestAdapter', 'getPreferredCanvasFormat') ? gpu : undefined;
}

function isSceneGPUCanvasContext(value: unknown): value is SceneGPUCanvasContext {
  return hasMethods(value, 'configure', 'unconfigure', 'getCurrentTexture');
}

function isSceneGPUDevice(value: unknown): value is SceneGPUDevice {
  return (
    hasMethods(value, 'createCommandEncoder', 'destroy') &&
    'lost' in value &&
    value.lost instanceof Promise &&
    'queue' in value &&
    hasMethods(value.queue, 'submit')
  );
}

function hasMethods<Key extends string>(value: unknown, ...names: Key[]): value is Record<Key, () => unknown> {
  return (
    typeof value === 'object' && value !== null && names.every(name => typeof Reflect.get(value, name) === 'function')
  );
}
