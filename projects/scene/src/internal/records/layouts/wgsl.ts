// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { UNPACK_RGBA8_WGSL } from '../../color/rgba8.js';
import { MARKER, LINE_VERTEX, POINT } from './built-ins.js';
import { FIELD_BYTE_WIDTHS, type FieldSpec, type LayoutDescriptor } from './define-layout.js';

export const MARKER_UNIFORMS_WGSL = /* wgsl */ `
struct SceneUniforms {
  viewProjection: mat4x4f,
  frameNormalTransform: mat4x4f,
  count: f32,
  pickId: u32,
  unitEnclosingRadius: f32,
  opacity: f32,
}
`;

export const MARKER_WGSL = storageLoader(MARKER, 'marker', 'marker');
export const STREAM_WGSL = storageLoader(POINT, 'stream', 'stream_vertex');
export const LINE_WGSL = storageLoader(LINE_VERTEX, 'line', 'line_vertex');

/** Derive both the unpacked vertex type and byte addressing from the CPU layout. */
function storageLoader(layout: LayoutDescriptor, storage: string, record: string): string {
  const struct = 'Nve' + record.replace(/(^|_)([a-z])/g, (_, _separator, letter: string) => letter.toUpperCase());
  const words = `nve_${storage}_words`;
  const fields = Object.entries(layout.fields).map(([name, field]) => {
    const property = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    const { type, load } = unpackField(field, words);
    return { declaration: `${property}: ${type},`, load };
  });
  return /* wgsl */ `
struct ${struct} {
  ${fields.map(field => field.declaration).join('\n  ')}
}

@group(1) @binding(0) var<storage, read> ${words}: array<u32>;
${UNPACK_RGBA8_WGSL}
fn nve_load_${record}(i: u32) -> ${struct} {
  let base = i * ${layout.stride / 4}u;
  return ${struct}(${fields.map(field => field.load).join(', ')});
}
`;
}

function unpackField(field: FieldSpec, words: string): { type: string; load: string } {
  const word = (index: number) => `${words}[base${index ? ` + ${index}u` : ''}]`;
  const start = field.offset / 4;
  if (field.type === 'unorm8x4') return { type: 'vec4f', load: `nve_unpack_unorm8x4(${word(start)})` };
  if (field.type === 'u32') return { type: 'u32', load: word(start) };
  const length = FIELD_BYTE_WIDTHS[field.type] / 4;
  const type = length === 1 ? 'f32' : `vec${length}f`;
  const components = Array.from({ length }, (_, index) => `bitcast<f32>(${word(start + index)})`).join(', ');
  return { type, load: length === 1 ? components : `${type}(${components})` };
}
