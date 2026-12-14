// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LINE_WGSL, STREAM_WGSL } from '../records/layouts/wgsl.js';
import type { SceneGPURenderPipelineDevice, SceneGPURenderPipeline } from '../gpu/platform.js';
import { PICK_OUTPUT_WGSL } from './picking/wgsl.js';
import { SRGB_TO_LINEAR_WGSL } from '../color/transfer.js';
import { POLYLINE_JOIN_VERTEX_COUNT, POLYLINE_WGSL } from '../math/polyline.js';
import { LINE_TOPOLOGY_WGSL } from '../algorithms/line-topology.js';
import { OIT_WGSL, oitTargetStates } from './transparency.js';
import { CHECKERBOARD_SHADER } from './checkerboard-shader.js';

export interface StreamPipelines {
  readonly checkerboard: PipelinePair;
  readonly biasedLine: PipelinePair;
  readonly line: PipelinePair;
  readonly point: PipelinePair;
  readonly triangle: PipelinePair;
}

interface PipelinePair {
  readonly opaque: SceneGPURenderPipeline;
  readonly transparent: SceneGPURenderPipeline;
}

/** Positive depth bias keeps co-planar reference grids behind scene geometry. */
export const GRID_DEPTH_BIAS = 3000;

interface PairOptions {
  readonly code: string;
  readonly device: SceneGPURenderPipelineDevice;
  readonly format: string;
  readonly depthBias?: number;
}

export function createStreamPipelines(device: SceneGPURenderPipelineDevice, format: string): StreamPipelines {
  let checkerboard: PipelinePair | undefined;
  return {
    get checkerboard() {
      return (checkerboard ??= createPair({ code: CHECKERBOARD_SHADER, depthBias: GRID_DEPTH_BIAS, device, format }));
    },
    line: createPair({ code: LINE_SHADER, device, format }),
    point: createPair({ code: POINT_SHADER, device, format }),
    triangle: createPair({ code: TRIANGLE_SHADER, device, format }),
    biasedLine: createPair({
      code: LINE_SHADER,
      depthBias: GRID_DEPTH_BIAS,
      device,
      format
    })
  };
}

function createPair(options: PairOptions): PipelinePair {
  const module = options.device.createShaderModule({ code: options.code });
  const create = (transparent: boolean) =>
    options.device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vertexMain' },
      fragment: {
        module,
        entryPoint: transparent ? 'fragmentOit' : 'fragmentMain',
        targets: transparent ? oitTargetStates() : [{ format: options.format }]
      },
      primitive: { topology: 'triangle-list', frontFace: 'ccw', cullMode: 'none' },
      depthStencil: {
        depthCompare: 'less',
        depthWriteEnabled: !transparent,
        format: 'depth24plus',
        ...(options.depthBias === undefined
          ? {}
          : { depthBias: options.depthBias, depthBiasClamp: 0, depthBiasSlopeScale: 0 })
      }
    });
  return { opaque: create(false), transparent: create(true) };
}

const SCENE_FIELDS =
  'viewProjection: mat4x4f, frame: mat4x4f, pixelRatio: f32, viewportWidth: f32, viewportHeight: f32, size: f32, count: f32';
const LINE_SCENE_FIELDS = `${SCENE_FIELDS}, topology: f32, worldUnit: f32, sourceCount: f32, segmentStart: f32, segmentCount: f32, joinStart: f32, joinCount: f32, segmentBase: f32`;

const COLOR_WGSL = /* wgsl */ `
${SRGB_TO_LINEAR_WGSL}
fn color(value: vec4f) -> vec4f { return vec4f(srgbToLinear(value.rgb) * value.a, value.a); }
`;

/** Composes stream color and ID/depth variants from their shared vertex calculations. */
export function createPointShader(options: { readonly pass: 'color' | 'pick' }): string {
  const pick = options.pass === 'pick';
  return /* wgsl */ `
${streamUniforms(pick)}
${STREAM_WGSL}
fn loadPoint(i: u32) -> NveStreamVertex {
  if (scene.planar == 0.0) { return nve_load_stream_vertex(i); }
  let base = i * 3u;
  return NveStreamVertex(
    vec3f(bitcast<f32>(nve_stream_words[base]), bitcast<f32>(nve_stream_words[base + 1u]), bitcast<f32>(nve_stream_words[base + 2u])),
    nve_unpack_unorm8x4(nve_stream_words[3u * (arrayLength(&nve_stream_words) / 4u) + i])
  );
}
fn corner(index: u32) -> vec2f { const values = array<vec2f, 6>(vec2f(-1.0,-1.0),vec2f(1.0,-1.0),vec2f(1.0,1.0),vec2f(-1.0,-1.0),vec2f(1.0,1.0),vec2f(-1.0,1.0)); return values[index]; }
fn pointOffset(shape: vec2f, clip: vec4f) -> vec2f { if (scene.worldUnit > 0.5) { let rowX = vec3f(scene.viewProjection[0].x, scene.viewProjection[1].x, scene.viewProjection[2].x); let rowY = vec3f(scene.viewProjection[0].y, scene.viewProjection[1].y, scene.viewProjection[2].y); return shape * scene.size * vec2f(length(rowX), length(rowY)) * 0.5; } let pixels = shape * scene.size * scene.pixelRatio * 0.5; return pixels * vec2f(2.0 / scene.viewportWidth, 2.0 / scene.viewportHeight) * clip.w; }
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Output { let point = loadPoint(index / 6u); let clip = scene.viewProjection * scene.frame * vec4f(point.position, 1.0); var output: Output; output.position = clip + vec4f(pointOffset(corner(index % 6u), clip), 0.0, 0.0); output.color = color(point.color); ${pick ? 'output.id = scene.pickId + index / 6u;' : ''} return output; }
${streamFragment(pick)}
`;
}

export function createTriangleShader(options: { readonly pass: 'color' | 'pick' }): string {
  const pick = options.pass === 'pick';
  return /* wgsl */ `
${streamUniforms(pick)}
${STREAM_WGSL}
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Output { let vertex = nve_load_stream_vertex(index); var output: Output; output.position = scene.viewProjection * scene.frame * vec4f(vertex.position, 1.0); output.color = color(vertex.color); ${pick ? 'output.id = scene.pickId + index / 3u;' : ''} return output; }
${streamFragment(pick)}
`;
}

const POINT_SHADER = createPointShader({ pass: 'color' });
const TRIANGLE_SHADER = createTriangleShader({ pass: 'color' });

function streamUniforms(pick: boolean): string {
  return /* wgsl */ `
struct Scene { ${SCENE_FIELDS}, planar: f32, worldUnit: f32${pick ? ', pickId: u32' : ''} }
@group(0) @binding(0) var<uniform> scene: Scene;
${pick ? PICK_OUTPUT_WGSL : ''}
struct Output { @builtin(position) position: vec4f, @location(0) color: vec4f ${pick ? ', @interpolate(flat) @location(1) id: u32' : ''} }
${COLOR_WGSL}
${OIT_WGSL}
`;
}

function streamFragment(pick: boolean): string {
  return pick
    ? '@fragment fn fragmentMain(input: Output) -> NvePickOutput { if (input.color.a <= 0.0) { discard; } return nve_pick_output(input.id, input.position.z); }'
    : '@fragment fn fragmentMain(input: Output) -> @location(0) vec4f { if (!nve_alpha_is_opaque(input.color.a)) { discard; } return input.color; } @fragment fn fragmentOit(input: Output) -> NveOitOutput { if (input.color.a <= 0.0 || nve_alpha_is_opaque(input.color.a)) { discard; } return nve_oit(input.color, input.position.z); }';
}

const LINE_BODY = /* wgsl */ `
${LINE_WGSL}
${LINE_TOPOLOGY_WGSL}
${POLYLINE_WGSL}
${COLOR_WGSL}
${OIT_WGSL}
struct LineOutput {
  @builtin(position) position: vec4f,
  @location(0) color: vec4f,
  @location(1) distance: f32,
  @interpolate(linear) @location(5) screenDistance: f32,
  @interpolate(flat) @location(2) segmentLength: f32,
  @interpolate(flat) @location(3) dashGap: vec2f,
  @interpolate(flat) @location(4) segmentIndex: u32,
}
fn corner(index: u32) -> vec2f { const values = array<vec2f, 6>(vec2f(0.0,-1.0),vec2f(0.0,1.0),vec2f(1.0,1.0),vec2f(0.0,-1.0),vec2f(1.0,1.0),vec2f(1.0,-1.0)); return values[index]; }
fn projected(position: vec3f) -> vec4f { return scene.viewProjection * scene.frame * vec4f(position, 1.0); }
fn pixels(clip: vec4f) -> vec2f { return clip.xy / clip.w * vec2f(scene.viewportWidth, scene.viewportHeight) * 0.5; }
fn clipOffset(position: vec4f, offset: vec2f) -> vec4f { return position + vec4f(offset * vec2f(2.0 / scene.viewportWidth, 2.0 / scene.viewportHeight) * position.w, 0.0, 0.0); }
fn empty(segment: u32) -> LineOutput { var output: LineOutput; output.position = vec4f(0.0,0.0,2.0,1.0); output.color = vec4f(0.0); output.distance = 0.0; output.screenDistance = 0.0; output.segmentLength = 0.0; output.dashGap = vec2f(0.0); output.segmentIndex = segment; return output; }
fn outputAt(position: vec4f, value: vec4f, distance: f32, screenDistance: f32, segmentLength: f32, dashGap: vec2f, segment: u32) -> LineOutput { var output: LineOutput; output.position = position; output.color = color(value); output.distance = distance; output.screenDistance = screenDistance; output.segmentLength = segmentLength; output.dashGap = dashGap; output.segmentIndex = segment; return output; }
fn segmentIdentity(segment: u32) -> u32 { return u32(scene.segmentBase) + segment - u32(scene.segmentStart); }
fn vertexIdentity(vertex: u32) -> u32 { return (u32(scene.segmentBase) + u32(scene.sourceCount) + vertex - u32(scene.segmentStart)) % u32(scene.sourceCount); }
fn screenSegment(segment: u32, shape: vec2f, count: u32) -> LineOutput { let startIndex = nve_line_segment_start(segment, u32(scene.topology)); let identity = segmentIdentity(segment); let start = nve_load_line_vertex(startIndex); let end = nve_load_line_vertex(nve_line_segment_end(segment, count, u32(scene.topology))); if (start.width <= 0.0) { return empty(identity); } let startClip = projected(start.position); let endClip = projected(end.position); let unit = nve_polyline_direction2(pixels(startClip), pixels(endClip)); if (dot(unit, unit) < 0.000001) { return empty(identity); } let normal = vec2f(-unit.y, unit.x); let halfWidth = start.width * scene.pixelRatio * 0.5; let base = select(startClip, endClip, shape.x > 0.5); let length = distance(pixels(startClip), pixels(endClip)); return outputAt(clipOffset(base, normal * halfWidth * shape.y), start.color, 0.0, shape.x * length, length, vec2f(start.dash, start.gap) * scene.pixelRatio, identity); }
fn worldSegment(segment: u32, shape: vec2f, count: u32) -> LineOutput { let startIndex = nve_line_segment_start(segment, u32(scene.topology)); let identity = segmentIdentity(segment); let start = nve_load_line_vertex(startIndex); let end = nve_load_line_vertex(nve_line_segment_end(segment, count, u32(scene.topology))); if (start.width <= 0.0) { return empty(identity); } let delta = end.position - start.position; let sideValue = cross(delta, start.normal); if (dot(delta, delta) < 0.000001 || dot(sideValue, sideValue) < 0.000001) { return empty(identity); } let side = normalize(sideValue); let base = select(start.position, end.position, shape.x > 0.5); let length = distance(start.position, end.position); return outputAt(projected(base + side * start.width * 0.5 * shape.y), start.color, shape.x * length, 0.0, length, vec2f(start.dash, start.gap), identity); }
fn screenJoin(join: u32, shape: u32, count: u32) -> LineOutput { let pointIndex = nve_line_join_vertex(join, u32(scene.topology)); let identity = vertexIdentity(pointIndex); let previousIndex = select(pointIndex - 1u, count - 1u, pointIndex == 0u); let nextIndex = select(pointIndex + 1u, 0u, pointIndex + 1u == count); let previous = nve_load_line_vertex(previousIndex); let point = nve_load_line_vertex(pointIndex); if (previous.width <= 0.0 || point.width <= 0.0 || previous.gap > 0.0 || point.gap > 0.0) { return empty(identity); } let pointClip = projected(point.position); let incoming = nve_polyline_direction2(pixels(projected(previous.position)), pixels(pointClip)); let outgoing = nve_polyline_direction2(pixels(pointClip), pixels(projected(nve_load_line_vertex(nextIndex).position))); let geometry = nve_polyline_join2(incoming, outgoing, vec2f(previous.width, point.width) * scene.pixelRatio * 0.5, shape); if (!geometry.valid) { return empty(identity); } return outputAt(clipOffset(pointClip, geometry.offset), point.color, 0.0, 0.0, 0.0, vec2f(0.0), identity); }
fn worldJoin(join: u32, shape: u32, count: u32) -> LineOutput { let pointIndex = nve_line_join_vertex(join, u32(scene.topology)); let identity = vertexIdentity(pointIndex); let previousIndex = select(pointIndex - 1u, count - 1u, pointIndex == 0u); let nextIndex = select(pointIndex + 1u, 0u, pointIndex + 1u == count); let previous = nve_load_line_vertex(previousIndex); let point = nve_load_line_vertex(pointIndex); let next = nve_load_line_vertex(nextIndex); if (previous.width <= 0.0 || point.width <= 0.0 || previous.gap > 0.0 || point.gap > 0.0) { return empty(identity); } let incoming = nve_polyline_direction3(previous.position, point.position); let outgoing = nve_polyline_direction3(point.position, next.position); let geometry = nve_polyline_join3(incoming, outgoing, previous.normal, point.normal, vec2f(previous.width, point.width) * 0.5, shape); if (!geometry.valid) { return empty(identity); } return outputAt(projected(point.position + geometry.offset), point.color, 0.0, 0.0, 0.0, vec2f(0.0), identity); }
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> LineOutput { let count = u32(scene.count); let segments = u32(scene.segmentCount); let segmentVertices = segments * 6u; if (index < segmentVertices) { let segment = u32(scene.segmentStart) + index / 6u; if (scene.worldUnit > 0.5) { return worldSegment(segment, corner(index % 6u), count); } return screenSegment(segment, corner(index % 6u), count); } let join = (index - segmentVertices) / ${POLYLINE_JOIN_VERTEX_COUNT}u; if (join >= u32(scene.joinCount)) { return empty(0u); } let point = u32(scene.joinStart) + join; if (scene.worldUnit > 0.5) { return worldJoin(point, (index-segmentVertices)%${POLYLINE_JOIN_VERTEX_COUNT}u, count); } return screenJoin(point, (index-segmentVertices)%${POLYLINE_JOIN_VERTEX_COUNT}u, count); }
fn lineVisible(input: LineOutput) -> bool { if (input.color.a <= 0.0) { return false; } let dash = input.dashGap.x; let gap = input.dashGap.y; if (gap <= 0.0) { return true; } let distanceAlong = select(input.screenDistance, input.distance, scene.worldUnit > 0.5); let period = dash + gap; let centered = distanceAlong - input.segmentLength * 0.5 + dash * 0.5; let phase = centered - floor(centered / period) * period; return phase <= dash; }
`;

function createLineShader(pick: boolean): string {
  const pickField = pick ? ', pickId: u32' : '';
  const fragment = pick
    ? /* wgsl */ `
${PICK_OUTPUT_WGSL}
@fragment fn fragmentMain(input: LineOutput) -> NvePickOutput { if (!lineVisible(input)) { discard; } let id = scene.pickId + input.segmentIndex; return nve_pick_output(id, input.position.z); }
`
    : /* wgsl */ `
@fragment fn fragmentMain(input: LineOutput) -> @location(0) vec4f { if (!lineVisible(input) || !nve_alpha_is_opaque(input.color.a)) { discard; } return input.color; }
@fragment fn fragmentOit(input: LineOutput) -> NveOitOutput { if (!lineVisible(input) || nve_alpha_is_opaque(input.color.a)) { discard; } return nve_oit(input.color, input.position.z); }
`;
  return `struct Scene { ${LINE_SCENE_FIELDS}${pickField} }\n@group(0) @binding(0) var<uniform> scene: Scene;\n${LINE_BODY}\n${fragment}`;
}

const LINE_SHADER = createLineShader(false);
export const LINE_PICK_SHADER = createLineShader(true);
