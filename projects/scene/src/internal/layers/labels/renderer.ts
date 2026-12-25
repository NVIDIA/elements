// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parseCSSColor, srgbToLinear } from '../../color/color.js';
import { UNPACK_RGBA8_WGSL } from '../../color/rgba8.js';
import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import { LABEL_TEXT_LIMIT } from '../../diagnostics/errors.js';
import { diagnosticReporterService } from '../../diagnostics/reporter.service.js';
import { planBufferUploads } from '../../gpu/buffer-upload-plan.js';
import { maximumStoragePartitionByteLength } from '../../gpu/partition.js';
import {
  scenePlatform,
  supportsSceneGPUDrawPass,
  type SceneGPUBindGroup,
  type SceneGPUBuffer,
  type SceneGPUDevice,
  type SceneGPUDrawPass,
  type SceneGPURenderPass,
  type SceneGPURenderPipelineDevice,
  type SceneGPURenderPipeline,
  type SceneGPUSampler,
  type SceneGPUTexture
} from '../../gpu/platform.js';
import { writeMat4ToFloat32 } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { LABEL } from '../../records/layouts/built-ins.js';
import { PICK_UNIFORM_OFFSETS } from '../../rendering/picking/uniform-offsets.js';
import { PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { createPreparationContext, PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import type { LabelRenderItem } from '../../rendering/render-items.js';
import { OIT_WGSL, oitTargetStates } from '../../rendering/transparency.js';
import { GenerationTasks, type GenerationTask } from '../../structures/generation-tasks.js';
import { getLabelFontAtlas, LABEL_REFERENCE_LINE_HEIGHT, type LabelFontAtlas } from './font/atlas.js';
import {
  createLabelGlyphRun,
  createLabelGlyphUpdates,
  LABEL_GLYPH_STRIDE,
  prepareLabelGlyphRun,
  type LabelGlyphLayout,
  type LabelGlyphRun,
  type LabelGlyphUpdate,
  type LabelWidthPrecision
} from './glyph-run.js';
import type { LabelLayerRenderData } from './layer-state.js';
import {
  LabelBudgetError,
  LabelTextBudget,
  MAX_LABEL_COUNT,
  MAX_LABEL_GLYPH_BYTES,
  validateLabelTextBudget
} from './limits.js';

const BUFFER_COPY_DST = 0x08;
const BUFFER_STORAGE = 0x80;
const BUFFER_UNIFORM = 0x40;
const TEXTURE_COPY_DST = 0x02;
const TEXTURE_BINDING = 0x04;
const LABEL_UNIFORM_BYTE_LENGTH = 176;

interface LabelRendererDevice extends SceneGPURenderPipelineDevice {
  readonly queue: SceneGPUDevice['queue'] & {
    writeBuffer(buffer: SceneGPUBuffer, bufferOffset: number, data: ArrayBufferView): void;
    writeTexture(
      destination: { texture: SceneGPUTexture },
      data: ArrayBufferView,
      layout: { bytesPerRow: number },
      size: { width: number; height: number }
    ): void;
  };
  createBindGroup(descriptor: Parameters<NonNullable<SceneGPUDevice['createBindGroup']>>[0]): SceneGPUBindGroup;
  createBuffer(descriptor: Parameters<NonNullable<SceneGPUDevice['createBuffer']>>[0]): SceneGPUBuffer;
  createSampler(descriptor?: Parameters<NonNullable<SceneGPUDevice['createSampler']>>[0]): SceneGPUSampler;
  createTexture(descriptor: Parameters<NonNullable<SceneGPUDevice['createTexture']>>[0]): SceneGPUTexture;
}

interface LabelLayerResources {
  bindGroups: WeakMap<SceneGPURenderPipeline, SceneGPUBindGroup>;
  readonly currentColor: Float32Array;
  currentColorSource: string | undefined;
  glyph: SceneGPUBuffer;
  glyphCapacity: number;
  glyphCount: number;
  glyphLayout: LabelGlyphLayout | undefined;
  label: SceneGPUBuffer;
  labelByteLength: number;
  labelCount: number;
  labelUploadPending: boolean;
  sourceCount: number;
  textVersion: number;
  // Hidden glyphs can still occupy their old ranges after a visible-prefix update.
  verifiedLabelCount: number;
  readonly uniform: SceneGPUBuffer;
  readonly uniformValues: Float32Array;
}

interface LabelBudgetCheck {
  readonly texts: readonly string[];
  readonly textVersion: number;
  budget?: LabelTextBudget;
  count: number;
  limit: number;
  valid: boolean;
}

interface LabelPreparation {
  readonly maxGlyphBytes: number;
  readonly count: number;
  readonly resources: LabelLayerResources;
  readonly sourceCount: number;
  readonly texts: string[];
  readonly textVersion: number;
  readonly widthPrecision: LabelWidthPrecision;
}

/** Owns the SDF atlas and GPU storage used by packed label layers. */
export class LabelRenderer {
  readonly #atlas: LabelFontAtlas;
  readonly #colorPipeline: SceneGPURenderPipeline;
  readonly #device: LabelRendererDevice;
  readonly #layers = new Map<HTMLElement, LabelLayerResources>();
  readonly #onFailure: (error: unknown) => void;
  readonly #budgetChecks = new WeakMap<HTMLElement, LabelBudgetCheck>();
  readonly #preparations = new GenerationTasks<HTMLElement, LabelPreparation>();
  readonly #pickId = new Uint32Array(1);
  readonly #pickPipeline: SceneGPURenderPipeline;
  readonly #sampler: SceneGPUSampler;
  readonly #texture: SceneGPUTexture;
  readonly #requestRender: () => void;
  readonly #recordByteLimit: number;

  constructor(
    device: LabelRendererDevice,
    requestRender: () => void = () => undefined,
    onFailure: (error: unknown) => void = () => undefined
  ) {
    this.#device = device;
    this.#recordByteLimit =
      Math.min(MAX_LABEL_COUNT, Math.floor(maximumStoragePartitionByteLength(device) / LABEL.stride)) * LABEL.stride;
    this.#requestRender = requestRender;
    this.#onFailure = onFailure;
    this.#atlas = getLabelFontAtlas();
    this.#sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.#texture = createAtlasTexture(device, this.#atlas);
    this.#colorPipeline = createLabelPipeline(device, 'color');
    this.#pickPipeline = createLabelPipeline(device, 'pick');
  }

  prepare(
    item: LabelRenderItem,
    projection: Matrix4,
    frame: { readonly pixelRatio: number; readonly viewportHeight: number; readonly viewportWidth: number }
  ): void {
    const bytes = item.data.bytes;
    if (!bytes || !item.data.ready || !this.#checkBudget(item)) {
      this.#suspendLayer(item);
      return;
    }
    const resources = this.#ensureResources(item, bytes);
    const uniforms = resources.uniformValues;
    writeLabelTransforms(uniforms, projection, item.frameMatrix);
    uniforms[32] = frame.pixelRatio;
    uniforms[33] = frame.viewportWidth;
    uniforms[34] = frame.viewportHeight;
    uniforms[35] = item.scaleUnit === 'world' ? 1 : 0;
    writeLayerCurrentColor(uniforms, resources, item.layer);
    uniforms[41] = item.opacity ?? 1;
    this.#device.queue.writeBuffer(resources.uniform, 0, uniforms);
  }

  /** Reports whether the current label generation has drawable GPU data installed. */
  readyFor(item: LabelRenderItem): boolean {
    if (this.#budgetChecks.get(item.layer)?.valid === false) return true;
    if (!item.data.ready || item.data.bytes === null || !item.data.hasVisibleText) return true;
    const resources = this.#layers.get(item.layer);
    return Boolean(
      resources &&
      resources.textVersion === item.data.textVersion &&
      resources.sourceCount === item.data.sourceCount &&
      resources.labelCount === item.data.count
    );
  }

  #glyphByteLimit(): number {
    return Math.min(
      MAX_LABEL_GLYPH_BYTES,
      this.#device.limits?.maxBufferSize ?? MAX_LABEL_GLYPH_BYTES,
      this.#device.limits?.maxStorageBufferBindingSize ?? MAX_LABEL_GLYPH_BYTES
    );
  }

  #checkBudget(item: LabelRenderItem): boolean {
    const limit = this.#glyphByteLimit();
    const { texts, textVersion, count } = item.data;
    let check = this.#budgetChecks.get(item.layer);
    if (!check || check.texts !== texts || check.textVersion !== textVersion) {
      check = {
        texts,
        textVersion,
        count,
        limit: -1,
        valid: check?.valid ?? true
      };
      this.#budgetChecks.set(item.layer, check);
    }
    if (check.count === count && check.limit === limit) return check.valid;
    if (check.count !== count && !check.budget) check.budget = new LabelTextBudget(texts);
    check.count = count;
    check.limit = limit;
    return this.#validateBudget(item.layer, check);
  }

  #validateBudget(layer: HTMLElement, check: LabelBudgetCheck): boolean {
    try {
      if (check.count * LABEL.stride > this.#recordByteLimit) {
        throw new LabelBudgetError('Active label records exceed the device storage limit.');
      }
      if (check.budget) check.budget.validate(check.count, check.limit);
      else validateLabelTextBudget(check.texts, check.count, check.limit);
      if (!check.valid) {
        diagnosticReporterService.update({
          active: false,
          code: LABEL_TEXT_LIMIT,
          element: layer,
          message: '',
          severity: 'error'
        });
      }
      check.valid = true;
      return true;
    } catch (error) {
      if (!(error instanceof LabelBudgetError)) throw error;
      check.valid = false;
      diagnosticReporterService.update({
        active: true,
        code: LABEL_TEXT_LIMIT,
        element: layer,
        message: error.message,
        severity: 'error'
      });
      return false;
    }
  }

  #suspendLayer({ data, layer }: LabelRenderItem): void {
    this.#preparations.cancel(layer);
    const resources = this.#layers.get(layer);
    if (!resources) return;
    resources.glyphCount = 0;
    // A rejected render can consume dirty ranges before they reach the GPU.
    if (data.ready && data.uploadRanges.length > 0) resources.labelUploadPending = true;
  }

  draw(pass: SceneGPURenderPass, item: LabelRenderItem): void {
    if (!supportsSceneGPUDrawPass(pass)) return;
    this.#draw(pass, item, this.#colorPipeline);
  }

  drawPick(pass: SceneGPURenderPass, item: LabelRenderItem, pickId: number): void {
    if (!supportsSceneGPUDrawPass(pass)) return;
    const resources = this.#layers.get(item.layer);
    if (!resources) return;
    this.#pickId[0] = pickId;
    this.#device.queue.writeBuffer(resources.uniform, PICK_UNIFORM_OFFSETS.label, this.#pickId);
    this.#draw(pass, item, this.#pickPipeline);
  }

  prune(liveLayers: ReadonlySet<HTMLElement>): void {
    for (const [layer, resources] of this.#layers) {
      if (liveLayers.has(layer)) continue;
      destroyLayerResources(resources);
      this.#layers.delete(layer);
      this.#preparations.cancel(layer);
    }
  }

  disconnect(): void {
    this.#layers.forEach(destroyLayerResources);
    this.#layers.clear();
    this.#preparations.clear();
    this.#texture.destroy?.();
  }

  #draw(pass: SceneGPUDrawPass, item: LabelRenderItem, pipeline: SceneGPURenderPipeline): void {
    const resources = this.#layers.get(item.layer);
    if (!resources || resources.glyphCount === 0 || !item.data.hasVisibleText) return;
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, this.#bindGroup(resources, pipeline));
    pass.draw(resources.glyphCount * 6);
  }

  #bindGroup(resources: LabelLayerResources, pipeline: SceneGPURenderPipeline): SceneGPUBindGroup {
    let bindGroup = resources.bindGroups.get(pipeline);
    if (bindGroup) return bindGroup;
    bindGroup = this.#device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: resources.uniform } },
        { binding: 1, resource: { buffer: resources.label } },
        { binding: 2, resource: { buffer: resources.glyph } },
        { binding: 3, resource: this.#sampler },
        { binding: 4, resource: this.#texture.createView() }
      ]
    });
    resources.bindGroups.set(pipeline, bindGroup);
    return bindGroup;
  }

  #ensureResources(item: LabelRenderItem, bytes: Uint8Array): LabelLayerResources {
    let resources = this.#layers.get(item.layer);
    if (!resources || resources.labelByteLength !== Math.min(bytes.byteLength, this.#recordByteLimit)) {
      resources = this.#replaceResources(item, bytes, resources);
    } else {
      this.#writeChangedLabels(resources, item, bytes);
    }
    this.#prepareChangedText(resources, item);
    return resources;
  }

  #replaceResources(
    item: LabelRenderItem,
    bytes: Uint8Array,
    previous: LabelLayerResources | undefined
  ): LabelLayerResources {
    this.#preparations.cancel(item.layer);
    const glyphCapacity = LABEL_GLYPH_STRIDE;
    const labelByteLength = Math.min(bytes.byteLength, this.#recordByteLimit);
    const resources: LabelLayerResources = {
      bindGroups: new WeakMap(),
      currentColor: new Float32Array([0, 0, 0, 1]),
      currentColorSource: undefined,
      glyph: this.#device.createBuffer({ size: glyphCapacity, usage: BUFFER_COPY_DST | BUFFER_STORAGE }),
      glyphCapacity,
      glyphCount: 0,
      glyphLayout: undefined,
      label: this.#device.createBuffer({
        size: Math.max(4, labelByteLength),
        usage: BUFFER_COPY_DST | BUFFER_STORAGE
      }),
      labelByteLength,
      labelCount: -1,
      labelUploadPending: false,
      sourceCount: -1,
      textVersion: -1,
      verifiedLabelCount: 0,
      uniform: this.#device.createBuffer({ size: LABEL_UNIFORM_BYTE_LENGTH, usage: BUFFER_COPY_DST | BUFFER_UNIFORM }),
      uniformValues: new Float32Array(LABEL_UNIFORM_BYTE_LENGTH / 4)
    };
    this.#writeAllLabels(resources, bytes);
    if (previous) destroyLayerResources(previous);
    this.#layers.set(item.layer, resources);
    return resources;
  }

  #writeChangedLabels(resources: LabelLayerResources, item: LabelRenderItem, bytes: Uint8Array): void {
    if (resources.labelUploadPending) {
      this.#writeAllLabels(resources, bytes);
      return;
    }
    // A copy-on-write publication can replace the CPU array while retaining the clean ranges.
    const byteLength = resources.labelByteLength;
    for (const range of planBufferUploads({ byteLength, ranges: item.data.uploadRanges })) {
      // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- The planner supplies disjoint aligned ranges to this bounded upload loop.
      this.#device.queue.writeBuffer(
        resources.label,
        range.offset,
        bytes.subarray(range.offset, range.offset + range.size)
      );
    }
  }

  #writeAllLabels(resources: LabelLayerResources, bytes: Uint8Array): void {
    const byteLength = resources.labelByteLength;
    if (byteLength > 0) {
      this.#device.queue.writeBuffer(
        resources.label,
        0,
        bytes.byteLength === byteLength ? bytes : bytes.subarray(0, byteLength)
      );
    }
    resources.labelUploadPending = false;
  }

  #prepareChangedText(resources: LabelLayerResources, item: LabelRenderItem): void {
    const { data, layer } = item;
    const pending = this.#preparations.get(layer);
    if (
      pending?.resources === resources &&
      pending.textVersion === data.textVersion &&
      pending.sourceCount === data.sourceCount &&
      pending.count === data.count
    )
      return;
    if (this.#reuseGlyphLayout(resources, item)) return;
    this.#prepareFullGlyphLayout(resources, item);
  }

  #prepareFullGlyphLayout(resources: LabelLayerResources, { data, layer }: LabelRenderItem): void {
    const preparation: LabelPreparation = {
      maxGlyphBytes: this.#glyphByteLimit(),
      count: data.count,
      resources,
      sourceCount: data.sourceCount,
      // eslint-disable-next-line local-performance/no-hot-path-collection-allocation -- Full rebuilds retain a stable capture across yields and later publications.
      texts: data.texts.slice(0, data.count),
      textVersion: data.textVersion,
      widthPrecision: labelGlyphWorkIsBounded(data.texts, data.count) ? 'number' : 'float32'
    };
    if (preparation.widthPrecision === 'number') {
      this.#preparations.cancel(layer);
      this.#installGlyphRun(
        resources,
        preparation,
        createLabelGlyphRun(preparation.texts, preparation.count, this.#atlas)
      );
      return;
    }
    const task = this.#preparations.start(layer, preparation);
    if (resources.sourceCount !== data.sourceCount || resources.labelCount !== data.count) {
      resources.glyphCount = 0;
    }
    void this.#runTextPreparation(task, data.isCurrentText);
  }

  #reuseGlyphLayout(resources: LabelLayerResources, item: LabelRenderItem): boolean {
    const { data, layer } = item;
    const layout = resources.glyphLayout;
    if (!layout || data.count >= layout.offsets.length) return false;
    if (resources.textVersion !== data.textVersion || data.count > resources.verifiedLabelCount) {
      const updates = createLabelGlyphUpdates({ atlas: this.#atlas, count: data.count, layout, texts: data.texts });
      if (!updates) return false;
      this.#writeGlyphUpdates(resources.glyph, layout, updates);
      resources.verifiedLabelCount = data.count;
      resources.textVersion = data.textVersion;
    }
    this.#preparations.cancel(layer);
    this.#selectGlyphPrefix(resources, data);
    return true;
  }

  #writeGlyphUpdates(glyph: SceneGPUBuffer, layout: LabelGlyphLayout, updates: readonly LabelGlyphUpdate[]): void {
    for (const { bytes, offset, start, texts } of updates) {
      // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- Bounded, adjacent updates share one glyph range.
      if (bytes.byteLength > 0) this.#device.queue.writeBuffer(glyph, offset, bytes);
      for (let index = 0; index < texts.length; index += 1) layout.texts[start + index] = texts[index] ?? '';
    }
  }

  async #runTextPreparation(
    task: GenerationTask<LabelPreparation>,
    isCurrentText: LabelLayerRenderData['isCurrentText']
  ): Promise<void> {
    const preparation = task.value;
    const isCurrent = () => task.isCurrent() && isCurrentText(preparation);
    try {
      const glyphRun = await prepareLabelGlyphRun({
        atlas: this.#atlas,
        maxGlyphBytes: preparation.maxGlyphBytes,
        context: createPreparationContext(isCurrent),
        count: preparation.count,
        texts: preparation.texts
      });
      if (!glyphRun || !isCurrent()) return;
      this.#installGlyphRun(preparation.resources, preparation, glyphRun);
      if (task.complete()) this.#requestRender();
    } catch (error) {
      if (isCurrent() && task.fail()) this.#onFailure(error);
    } finally {
      task.complete();
    }
  }

  #installGlyphRun(resources: LabelLayerResources, preparation: LabelPreparation, glyphRun: LabelGlyphRun): void {
    const required = glyphRun.bytes.byteLength;
    if (required > resources.glyphCapacity) {
      resources.glyph.destroy();
      resources.glyphCapacity = Math.min(
        nextBufferCapacity(required, LABEL_GLYPH_STRIDE),
        Math.floor(preparation.maxGlyphBytes / LABEL_GLYPH_STRIDE) * LABEL_GLYPH_STRIDE
      );
      resources.glyph = this.#device.createBuffer({
        size: resources.glyphCapacity,
        usage: BUFFER_COPY_DST | BUFFER_STORAGE
      });
      resources.bindGroups = new WeakMap();
    }
    if (required > 0) this.#device.queue.writeBuffer(resources.glyph, 0, glyphRun.bytes);
    resources.glyphLayout = {
      offsets: glyphRun.offsets,
      texts: preparation.texts,
      widthPrecision: preparation.widthPrecision
    };
    resources.verifiedLabelCount = preparation.count;
    this.#selectGlyphPrefix(resources, preparation);
    resources.textVersion = preparation.textVersion;
  }

  #selectGlyphPrefix(
    resources: LabelLayerResources,
    prefix: Pick<LabelLayerRenderData, 'count' | 'sourceCount'>
  ): void {
    resources.glyphCount = resources.glyphLayout?.offsets[prefix.count] ?? 0;
    resources.labelCount = prefix.count;
    resources.sourceCount = prefix.sourceCount;
  }
}

export function supportsLabelRenderer(device: SceneGPUDevice): device is LabelRendererDevice {
  return (
    typeof device.createBindGroup === 'function' &&
    typeof device.createBuffer === 'function' &&
    typeof device.createRenderPipeline === 'function' &&
    typeof device.createSampler === 'function' &&
    typeof device.createShaderModule === 'function' &&
    typeof device.createTexture === 'function' &&
    typeof device.queue.writeBuffer === 'function' &&
    typeof device.queue.writeTexture === 'function'
  );
}

function createAtlasTexture(device: LabelRendererDevice, atlas: LabelFontAtlas): SceneGPUTexture {
  const texture = device.createTexture({
    format: 'r8unorm',
    size: [atlas.width, atlas.height],
    usage: TEXTURE_COPY_DST | TEXTURE_BINDING
  });
  device.queue.writeTexture(
    { texture },
    atlas.data,
    { bytesPerRow: atlas.width },
    { width: atlas.width, height: atlas.height }
  );
  return texture;
}

function createLabelPipeline(device: LabelRendererDevice, pass: 'color' | 'pick'): SceneGPURenderPipeline {
  const module = device.createShaderModule({ code: createLabelShader(pass) });
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' },
    fragment: {
      module,
      entryPoint: 'fragmentMain',
      targets: pass === 'color' ? oitTargetStates() : [{ format: 'rgba8uint' }, { format: 'r32float' }]
    },
    primitive: { topology: 'triangle-list', frontFace: 'ccw', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: pass === 'pick', depthCompare: 'less' }
  });
}

// eslint-disable-next-line max-lines-per-function -- Shared color and picking WGSL stays together to preserve identical glyph geometry.
function createLabelShader(pass: 'color' | 'pick'): string {
  const pick = pass === 'pick';
  return /* wgsl */ `
struct Scene {
  viewProjection: mat4x4f,
  frame: mat4x4f,
  pixelRatio: f32,
  viewportWidth: f32,
  viewportHeight: f32,
  worldUnit: f32,
  currentColor: vec4f,
  pickId: u32,
  opacity: f32,
}
struct Label { position: vec3f, scale: f32, color: vec4f }
struct Glyph { labelIndex: u32, xy: vec2f, size: vec2f, uv1: vec2f, uv2: vec2f }
struct Output {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) uv: vec2f,
  @interpolate(flat) @location(2) labelIndex: u32,
}
${pick ? PICK_OUTPUT_WGSL : OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
${UNPACK_RGBA8_WGSL}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> labelWords: array<u32>;
@group(0) @binding(2) var<storage, read> glyphWords: array<u32>;
@group(0) @binding(3) var atlasSampler: sampler;
@group(0) @binding(4) var atlasTexture: texture_2d<f32>;
fn loadLabel(index: u32) -> Label {
  let offset = index * 6u;
  let packed = labelWords[offset + 4u];
  let encoded = nve_unpack_unorm8x4(packed);
  let linear = srgbToLinear(encoded.rgb);
  let color = select(vec4f(linear, encoded.a), scene.currentColor, labelWords[offset + 5u] != 0u);
  return Label(vec3f(bitcast<f32>(labelWords[offset]), bitcast<f32>(labelWords[offset + 1u]), bitcast<f32>(labelWords[offset + 2u])), bitcast<f32>(labelWords[offset + 3u]), color);
}
fn loadGlyph(index: u32) -> Glyph {
  let offset = index * 9u;
  return Glyph(glyphWords[offset], vec2f(bitcast<f32>(glyphWords[offset + 1u]), bitcast<f32>(glyphWords[offset + 2u])), vec2f(bitcast<f32>(glyphWords[offset + 3u]), bitcast<f32>(glyphWords[offset + 4u])), vec2f(bitcast<f32>(glyphWords[offset + 5u]), bitcast<f32>(glyphWords[offset + 6u])), vec2f(bitcast<f32>(glyphWords[offset + 7u]), bitcast<f32>(glyphWords[offset + 8u])));
}
fn corner(index: u32) -> vec2f {
  const values = array<vec2f, 6>(vec2f(0.0,0.0),vec2f(1.0,0.0),vec2f(1.0,1.0),vec2f(0.0,0.0),vec2f(1.0,1.0),vec2f(0.0,1.0));
  return values[index];
}
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Output {
  let glyph = loadGlyph(index / 6u);
  let label = loadLabel(glyph.labelIndex);
  let shape = corner(index % 6u);
  let local = (glyph.xy + glyph.size * shape) * (label.scale / ${String(LABEL_REFERENCE_LINE_HEIGHT)}.0);
  let anchor = scene.viewProjection * scene.frame * vec4f(label.position, 1.0);
  var offset: vec2f;
  if (scene.worldUnit > 0.5) {
    let rowX = vec3f(scene.viewProjection[0].x, scene.viewProjection[1].x, scene.viewProjection[2].x);
    let rowY = vec3f(scene.viewProjection[0].y, scene.viewProjection[1].y, scene.viewProjection[2].y);
    offset = local * vec2f(length(rowX), length(rowY));
  } else {
    let pixels = local * scene.pixelRatio;
    offset = pixels * vec2f(2.0 / scene.viewportWidth, 2.0 / scene.viewportHeight) * anchor.w;
  }
  var output: Output;
  output.position = anchor + vec4f(offset, 0.0, 0.0);
  output.color = vec4f(label.color.rgb * label.color.a, label.color.a) * scene.opacity;
  output.uv = mix(glyph.uv1, glyph.uv2, shape);
  output.labelIndex = glyph.labelIndex;
  return output;
}
fn coverage(input: Output) -> f32 {
  let distance = textureSample(atlasTexture, atlasSampler, input.uv).r;
  let width = max(fwidth(distance), 0.001);
  return smoothstep(0.75 - width, 0.75 + width, distance);
}
${
  pick
    ? '@fragment fn fragmentMain(input: Output) -> NvePickOutput { if (coverage(input) <= 0.5 || input.color.a <= 0.0) { discard; } let id = scene.pickId + input.labelIndex; return nve_pick_output(id, input.position.z); }'
    : '@fragment fn fragmentMain(input: Output) -> NveOitOutput { let alpha = input.color.a * coverage(input); if (alpha <= 0.0) { discard; } return nve_oit(vec4f(input.color.rgb * alpha / max(input.color.a, 0.00001), alpha), input.position.z); }'
}
`;
}

function nextBufferCapacity(required: number, stride: number): number {
  let capacity = stride;
  while (capacity < required) capacity *= 2;
  return capacity;
}

function labelGlyphWorkIsBounded(texts: readonly string[], count: number): boolean {
  let work = count;
  if (work > PREPARATION_CHUNK_SIZE) return false;
  for (let index = 0; index < count; index += 1) {
    // Glyph generation traverses each string twice: once for metrics and once for bytes.
    work += (texts[index]?.length ?? 0) * 2;
    if (work > PREPARATION_CHUNK_SIZE) return false;
  }
  return true;
}

function writeLabelTransforms(uniforms: Float32Array, projection: Matrix4, frame: Matrix4): void {
  uniforms.fill(0);
  writeMat4ToFloat32(uniforms, projection);
  writeMat4ToFloat32(uniforms, frame, 16);
}

function writeLayerCurrentColor(uniforms: Float32Array, resources: LabelLayerResources, layer: HTMLElement): void {
  const source = getInheritedColorSource(layer);
  if (resources.currentColorSource !== source) {
    const color = parseCSSColor(source) ?? [0, 0, 0, 1];
    resources.currentColor[0] = srgbToLinear(color[0]);
    resources.currentColor[1] = srgbToLinear(color[1]);
    resources.currentColor[2] = srgbToLinear(color[2]);
    resources.currentColor[3] = color[3];
    resources.currentColorSource = source;
  }
  uniforms.set(resources.currentColor, 36);
}

function getInheritedColorSource(layer: HTMLElement): string {
  let element: HTMLElement | null = layer;
  while (element) {
    const source = scenePlatform.getComputedStyle(element).color;
    if (source) return source;
    element = element.parentElement;
  }
  return '';
}

function destroyLayerResources(resources: LabelLayerResources): void {
  resources.glyph.destroy();
  resources.label.destroy();
  resources.uniform.destroy();
}
