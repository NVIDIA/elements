// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parseCSSColor, srgbToLinear } from '../../color/color.js';
import { SRGB_TO_LINEAR_WGSL } from '../../color/transfer.js';
import { reportError } from '../../diagnostics/reporter.service.js';
import { planBufferUploads } from '../../gpu/buffer-upload-plan.js';
import { maximumStoragePartitionByteLength } from '../../gpu/partition.js';
import type * as gpu from '../../gpu/platform.js';
import {
  BUFFER_USAGE,
  TEXTURE_USAGE,
  scenePlatform,
  supportsSceneTextureUpload,
  supportsSceneGPUDrawPass
} from '../../gpu/platform.js';
import { withResourceRollback } from '../../gpu/uploaded-buffer.js';
import { writeMat4ToFloat32 } from '../../math/mat4.js';
import type { Matrix4 } from '../../math/types.js';
import { LABEL } from '../../records/layouts/built-ins.js';
import { createStorageLoader } from '../../records/layouts/wgsl.js';
import { createGeometryPipeline } from '../../rendering/geometry-pipelines.js';
import { PICK_UNIFORM_OFFSETS } from '../../rendering/picking/uniform-offsets.js';
import { createPickFragment, PICK_OUTPUT_WGSL } from '../../rendering/picking/wgsl.js';
import { createPreparationContext, PREPARATION_CHUNK_SIZE } from '../../rendering/preparation.js';
import type { LabelRenderItem } from '../../rendering/render-items.js';
import { OIT_WGSL } from '../../rendering/transparency.js';
import { GenerationTasks, type GenerationTask } from '../../structures/generation-tasks.js';
import { getLabelFontAtlas, LABEL_REFERENCE_LINE_HEIGHT, type LabelFontAtlas } from './font/atlas.js';
import type * as glyphs from './glyph-run.js';
import { createLabelGlyphRun, createLabelGlyphUpdates, prepareLabelGlyphRun } from './glyph-run.js';
import type { LabelLayerRenderData } from './layer-state.js';
import {
  LABEL_GLYPH_LAYOUT,
  LABEL_GLYPH_STRIDE,
  LabelBudgetError,
  LabelTextBudget,
  MAX_LABEL_COUNT,
  MAX_LABEL_GLYPH_BYTES,
  validateLabelTextBudget
} from './limits.js';

const LABEL_UNIFORM_BYTE_LENGTH = 176;
const LABEL_STORAGE_USAGE = BUFFER_USAGE.COPY_DST | BUFFER_USAGE.STORAGE;
type LabelPass = 'color' | 'pick';

interface InstalledGlyphLayout extends glyphs.LabelGlyphLayout {
  prefix: LabelTextGeneration;
  /** Hidden glyphs can still occupy their former offsets after a visible-prefix update. */
  verifiedCount: number;
}

interface LabelLayerResources {
  bindGroups: Partial<Record<LabelPass, gpu.SceneGPUBindGroup>>;
  currentColorSource: string | undefined;
  glyph?: { readonly buffer: gpu.SceneGPUBuffer; readonly capacity: number };
  glyphCount: number;
  glyphLayout?: InstalledGlyphLayout;
  label: gpu.SceneGPUBuffer;
  labelByteLength: number;
  labelUploadPending: boolean;
  readonly uniform: gpu.SceneGPUBuffer;
  readonly uniformValues: Float32Array;
}

interface LabelBudgetCheck {
  readonly texts: readonly string[];
  readonly textVersion: number;
  budget?: LabelTextBudget;
  count: number;
  valid: boolean;
}

interface LabelPreparation extends LabelTextGeneration {
  readonly texts: string[];
  readonly widthPrecision: glyphs.LabelWidthPrecision;
}

/** Owns the SDF atlas and GPU storage used by packed label layers. */
export class LabelRenderer {
  readonly #atlas: LabelFontAtlas;
  readonly #pipelines: Readonly<Record<LabelPass, gpu.SceneGPURenderPipeline>>;
  readonly #device: gpu.SceneTextureUploadDevice;
  readonly #layers = new Map<HTMLElement, LabelLayerResources>();
  readonly #onFailure: (error: unknown) => void;
  readonly #budgetChecks = new WeakMap<HTMLElement, LabelBudgetCheck>();
  readonly #preparations = new GenerationTasks<LabelLayerResources, LabelPreparation>();
  readonly #pickId = new Uint32Array(1);
  readonly #sampler: gpu.SceneGPUSampler;
  readonly #texture: gpu.SceneGPUTexture;
  #atlasView?: gpu.SceneGPUTextureView;
  readonly #requestRender: () => void;
  readonly #recordByteLimit: number;
  readonly #glyphByteLimit: number;

  constructor(
    device: gpu.SceneTextureUploadDevice,
    requestRender: () => void = () => undefined,
    onFailure: (error: unknown) => void = () => undefined
  ) {
    this.#device = device;
    const storageLimit = maximumStoragePartitionByteLength(device);
    this.#recordByteLimit = Math.min(MAX_LABEL_COUNT, Math.floor(storageLimit / LABEL.stride)) * LABEL.stride;
    this.#glyphByteLimit = Math.min(MAX_LABEL_GLYPH_BYTES, storageLimit);
    this.#requestRender = requestRender;
    this.#onFailure = onFailure;
    this.#atlas = getLabelFontAtlas();
    this.#sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.#texture = createAtlasTexture(device, this.#atlas);
    this.#pipelines = { color: createLabelPipeline(device, 'color'), pick: createLabelPipeline(device, 'pick') };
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
    writeMat4ToFloat32(uniforms, projection);
    writeMat4ToFloat32(uniforms, item.frameMatrix, 16);
    uniforms[32] = frame.pixelRatio;
    uniforms[33] = frame.viewportWidth;
    uniforms[34] = frame.viewportHeight;
    uniforms[35] = item.scaleUnit === 'world' ? 1 : 0;
    writeLayerCurrentColor(resources, item.layer);
    uniforms[41] = item.opacity ?? 1;
    this.#device.queue.writeBuffer(resources.uniform, 0, uniforms);
  }

  /** Reports whether the current label generation has drawable GPU data installed. */
  readyFor(item: LabelRenderItem): boolean {
    if (this.#budgetChecks.get(item.layer)?.valid === false) return true;
    if (!item.data.ready || item.data.bytes === null || !item.data.hasVisibleText) return true;
    const prefix = this.#layers.get(item.layer)?.glyphLayout?.prefix;
    return prefix !== undefined && sameTextGeneration(prefix, item.data);
  }

  #checkBudget({ data, layer }: LabelRenderItem): boolean {
    const { texts, textVersion, count } = data;
    let check = this.#budgetChecks.get(layer);
    if (!check || check.texts !== texts || check.textVersion !== textVersion) {
      check = { texts, textVersion, count, valid: check?.valid ?? true };
      this.#budgetChecks.set(layer, check);
    } else {
      if (check.count === count) return check.valid;
      check.budget ??= new LabelTextBudget(texts);
      check.count = count;
    }
    return this.#validateBudget(layer, check);
  }

  #validateBudget(layer: HTMLElement, check: LabelBudgetCheck): boolean {
    try {
      if (check.count * LABEL.stride > this.#recordByteLimit) {
        throw new LabelBudgetError('Active label records exceed the device storage limit.');
      }
      if (check.budget) check.budget.validate(check.count, this.#glyphByteLimit);
      else validateLabelTextBudget(check.texts, check.count, this.#glyphByteLimit);
      if (!check.valid) reportError(layer, 'label-text-limit');
      return (check.valid = true);
    } catch (error) {
      if (!(error instanceof LabelBudgetError)) throw error;
      check.valid = false;
      reportError(layer, 'label-text-limit', error.message);
      return false;
    }
  }

  #suspendLayer({ data, layer }: LabelRenderItem): void {
    const resources = this.#layers.get(layer);
    if (!resources) return;
    this.#preparations.cancel(resources);
    resources.glyphCount = 0;
    // A rejected render can consume dirty ranges before they reach the GPU.
    if (data.ready && data.uploadRanges.length > 0) resources.labelUploadPending = true;
  }

  prune(liveLayers: ReadonlySet<HTMLElement>): void {
    for (const [layer, resources] of this.#layers) {
      if (liveLayers.has(layer)) continue;
      this.#retireResources(resources);
      this.#layers.delete(layer);
    }
  }

  disconnect(): void {
    this.#layers.forEach(resources => this.#retireResources(resources));
    this.#layers.clear();
    this.#texture.destroy?.();
  }

  draw(pass: gpu.SceneGPURenderPass, item: LabelRenderItem, pickId?: number): void {
    if (!supportsSceneGPUDrawPass(pass)) return;
    const resources = this.#layers.get(item.layer);
    const glyph = resources?.glyph;
    if (!glyph || resources.glyphCount === 0 || !item.data.hasVisibleText) return;
    if (pickId !== undefined) {
      this.#pickId[0] = pickId;
      this.#device.queue.writeBuffer(resources.uniform, PICK_UNIFORM_OFFSETS.label, this.#pickId);
    }
    const kind = pickId === undefined ? 'color' : 'pick';
    const pipeline = this.#pipelines[kind];
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, (resources.bindGroups[kind] ??= this.#createBindGroup(resources, pipeline, glyph.buffer)));
    pass.draw(resources.glyphCount * 6);
  }

  #createBindGroup(
    resources: LabelLayerResources,
    pipeline: gpu.SceneGPURenderPipeline,
    glyph: gpu.SceneGPUBuffer
  ): gpu.SceneGPUBindGroup {
    return this.#device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: resources.uniform } },
        { binding: 1, resource: { buffer: resources.label } },
        { binding: 2, resource: { buffer: glyph } },
        { binding: 3, resource: this.#sampler },
        { binding: 4, resource: (this.#atlasView ??= this.#texture.createView()) }
      ]
    });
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
    if (previous) this.#preparations.cancel(previous);
    const labelByteLength = Math.min(bytes.byteLength, this.#recordByteLimit);
    const resources = withResourceRollback(track => {
      const replacement: LabelLayerResources = {
        bindGroups: {},
        currentColorSource: undefined,
        glyphCount: 0,
        label: track(this.#device.createBuffer({ size: Math.max(4, labelByteLength), usage: LABEL_STORAGE_USAGE })),
        labelByteLength,
        labelUploadPending: false,
        uniform: track(
          this.#device.createBuffer({
            size: LABEL_UNIFORM_BYTE_LENGTH,
            usage: BUFFER_USAGE.COPY_DST | BUFFER_USAGE.UNIFORM
          })
        ),
        uniformValues: new Float32Array(LABEL_UNIFORM_BYTE_LENGTH / 4)
      };
      this.#writeAllLabels(replacement, bytes);
      return replacement;
    });
    if (previous) this.#retireResources(previous);
    this.#layers.set(item.layer, resources);
    return resources;
  }

  #writeChangedLabels(resources: LabelLayerResources, item: LabelRenderItem, bytes: Uint8Array): void {
    if (resources.labelUploadPending) return this.#writeAllLabels(resources, bytes);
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

  #prepareChangedText(resources: LabelLayerResources, { data }: LabelRenderItem): void {
    const pending = this.#preparations.get(resources);
    if (pending && sameTextGeneration(pending, data)) return;
    if (this.#reuseGlyphLayout(resources, data)) return;
    const preparation: LabelPreparation = {
      ...textGeneration(data),
      // eslint-disable-next-line local-performance/no-hot-path-collection-allocation -- Full rebuilds retain a stable capture across yields and later publications.
      texts: data.texts.slice(0, data.count),
      widthPrecision: labelGlyphWorkIsBounded(data.texts, data.count) ? 'number' : 'float32'
    };
    if (preparation.widthPrecision === 'number') {
      this.#preparations.cancel(resources);
      this.#installGlyphRun(
        resources,
        preparation,
        createLabelGlyphRun(preparation.texts, preparation.count, this.#atlas)
      );
      return;
    }
    const task = this.#preparations.start(resources, preparation);
    const prefix = resources.glyphLayout?.prefix;
    if (prefix?.sourceCount !== data.sourceCount || prefix.count !== data.count) resources.glyphCount = 0;
    void this.#runTextPreparation(resources, task, data.isCurrentText);
  }

  #reuseGlyphLayout(resources: LabelLayerResources, data: LabelLayerRenderData): boolean {
    const layout = resources.glyphLayout;
    if (!layout || data.count >= layout.offsets.length) return false;
    if (layout.prefix.textVersion !== data.textVersion || data.count > layout.verifiedCount) {
      const updates = createLabelGlyphUpdates({
        atlas: this.#atlas,
        count: data.count,
        layout,
        texts: data.texts
      });
      if (!updates) return false;
      this.#writeGlyphUpdates(resources.glyph?.buffer, layout, updates);
      layout.verifiedCount = data.count;
    }
    this.#preparations.cancel(resources);
    if (!sameTextGeneration(layout.prefix, data)) {
      layout.prefix = textGeneration(data);
    }
    resources.glyphCount = layout.offsets[data.count] ?? 0;
    return true;
  }

  #writeGlyphUpdates(
    glyph: gpu.SceneGPUBuffer | undefined,
    layout: glyphs.LabelGlyphLayout,
    updates: readonly glyphs.LabelGlyphUpdate[]
  ): void {
    for (const { bytes, offset, start, texts } of updates) {
      if (bytes.byteLength > 0) {
        if (!glyph) throw new Error('The retained label glyph buffer is unavailable.');
        // eslint-disable-next-line local-performance/no-gpu-upload-in-loop -- Bounded, adjacent updates share one glyph range.
        this.#device.queue.writeBuffer(glyph, offset, bytes);
      }
      for (let index = 0; index < texts.length; index += 1) layout.texts[start + index] = texts[index] ?? '';
    }
  }

  async #runTextPreparation(
    resources: LabelLayerResources,
    task: GenerationTask<LabelPreparation>,
    isCurrentText: LabelLayerRenderData['isCurrentText']
  ): Promise<void> {
    const preparation = task.value;
    const isCurrent = () => task.isCurrent() && isCurrentText(preparation);
    try {
      const glyphRun = await prepareLabelGlyphRun({
        atlas: this.#atlas,
        maxGlyphBytes: this.#glyphByteLimit,
        context: createPreparationContext(isCurrent),
        count: preparation.count,
        texts: preparation.texts
      });
      if (!glyphRun || !isCurrent()) return;
      this.#installGlyphRun(resources, preparation, glyphRun);
      if (task.complete()) this.#requestRender();
    } catch (error) {
      if (isCurrent() && task.fail()) this.#onFailure(error);
    } finally {
      task.complete();
    }
  }

  #installGlyphRun(
    resources: LabelLayerResources,
    preparation: LabelPreparation,
    glyphRun: glyphs.LabelGlyphRun
  ): void {
    this.#uploadGlyphRun(resources, glyphRun.bytes);
    resources.glyphLayout = {
      offsets: glyphRun.offsets,
      texts: preparation.texts,
      widthPrecision: preparation.widthPrecision,
      prefix: preparation,
      verifiedCount: preparation.count
    };
    resources.glyphCount = glyphRun.offsets[preparation.count] ?? 0;
  }

  #retireResources(resources: LabelLayerResources): void {
    this.#preparations.cancel(resources);
    resources.glyph?.buffer.destroy();
    resources.label.destroy();
    resources.uniform.destroy();
  }

  #uploadGlyphRun(resources: LabelLayerResources, bytes: Uint8Array): void {
    if (bytes.byteLength === 0) return;
    const previous = resources.glyph;
    if (previous && bytes.byteLength <= previous.capacity) {
      this.#device.queue.writeBuffer(previous.buffer, 0, bytes);
      return;
    }
    const capacity = Math.min(
      nextBufferCapacity(bytes.byteLength, LABEL_GLYPH_STRIDE),
      Math.floor(this.#glyphByteLimit / LABEL_GLYPH_STRIDE) * LABEL_GLYPH_STRIDE
    );
    resources.glyph = withResourceRollback(track => {
      const buffer = track(this.#device.createBuffer({ size: capacity, usage: LABEL_STORAGE_USAGE }));
      this.#device.queue.writeBuffer(buffer, 0, bytes);
      return { buffer, capacity };
    });
    resources.bindGroups = {};
    previous?.buffer.destroy();
  }
}

type LabelTextGeneration = Pick<LabelLayerRenderData, 'count' | 'sourceCount' | 'textVersion'>;

function textGeneration({ count, sourceCount, textVersion }: LabelTextGeneration): LabelTextGeneration {
  return { count, sourceCount, textVersion };
}

function sameTextGeneration(left: LabelTextGeneration, right: LabelTextGeneration): boolean {
  return left.textVersion === right.textVersion && left.sourceCount === right.sourceCount && left.count === right.count;
}

export { supportsSceneTextureUpload as supportsLabelRenderer };

function createAtlasTexture(device: gpu.SceneTextureUploadDevice, atlas: LabelFontAtlas): gpu.SceneGPUTexture {
  const texture = device.createTexture({
    format: 'r8unorm',
    size: [atlas.width, atlas.height],
    usage: TEXTURE_USAGE.COPY_DST | TEXTURE_USAGE.TEXTURE_BINDING
  });
  device.queue.writeTexture(
    { texture },
    atlas.data,
    { bytesPerRow: atlas.width },
    { width: atlas.width, height: atlas.height }
  );
  return texture;
}

function createLabelPipeline(device: gpu.SceneTextureUploadDevice, pass: LabelPass): gpu.SceneGPURenderPipeline {
  const module = device.createShaderModule({ code: createLabelShader(pass) });
  return createGeometryPipeline(
    device,
    { module },
    pass === 'pick' ? { kind: 'pick' } : { kind: 'transparent', entryPoint: 'fragmentMain' }
  );
}

const LABEL_WGSL = createStorageLoader(LABEL, 'label', { group: 0, binding: 1 });
const GLYPH_WGSL = createStorageLoader(LABEL_GLYPH_LAYOUT, 'glyph', { group: 0, binding: 2 });

// eslint-disable-next-line max-lines-per-function -- Shared color and picking WGSL stays together to preserve identical glyph geometry.
function createLabelShader(pass: LabelPass): string {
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
struct Output {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) uv: vec2f,
  @interpolate(flat) @location(2) labelIndex: u32,
}
${pick ? PICK_OUTPUT_WGSL : OIT_WGSL}
${SRGB_TO_LINEAR_WGSL}
${LABEL_WGSL}
${GLYPH_WGSL}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(3) var atlasSampler: sampler;
@group(0) @binding(4) var atlasTexture: texture_2d<f32>;
fn corner(index: u32) -> vec2f {
  const values = array<vec2f, 6>(vec2f(0.0,0.0),vec2f(1.0,0.0),vec2f(1.0,1.0),vec2f(0.0,0.0),vec2f(1.0,1.0),vec2f(0.0,1.0));
  return values[index];
}
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Output {
  let glyph = nve_load_glyph(index / 6u);
  let label = nve_load_label(glyph.labelIndex);
  let encoded = label.color;
  let linear = srgbToLinear(encoded.rgb);
  let color = select(vec4f(linear, encoded.a), scene.currentColor, label.useCurrentColor != 0u);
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
  output.color = vec4f(color.rgb * color.a, color.a) * scene.opacity;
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
    ? createPickFragment({
        discard: 'coverage(input) <= 0.5 || input.color.a <= 0.0',
        id: 'scene.pickId + input.labelIndex'
      })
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

function writeLayerCurrentColor(resources: LabelLayerResources, layer: HTMLElement): void {
  const source = getInheritedColorSource(layer);
  if (resources.currentColorSource === source) return;
  const color = parseCSSColor(source) ?? [0, 0, 0, 1];
  const uniforms = resources.uniformValues;
  uniforms[36] = srgbToLinear(color[0]);
  uniforms[37] = srgbToLinear(color[1]);
  uniforms[38] = srgbToLinear(color[2]);
  uniforms[39] = color[3];
  resources.currentColorSource = source;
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
