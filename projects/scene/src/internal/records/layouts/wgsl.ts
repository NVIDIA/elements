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

export const MARKER_WGSL = createStorageLoader(MARKER, 'marker');
export const STREAM_WGSL = createStorageLoader(POINT, 'stream_vertex', { storage: 'stream' });
export const LINE_WGSL = createStorageLoader(LINE_VERTEX, 'line_vertex', { storage: 'line' });

/** Derive both the unpacked vertex type and byte addressing from the CPU layout. */
export function createStorageLoader(
  layout: LayoutDescriptor,
  record: string,
  {
    storage = record,
    group = 1,
    binding = 0
  }: {
    readonly storage?: string;
    readonly group?: number;
    readonly binding?: number;
  } = {}
): string {
  const struct = 'Nve' + record.replace(/(^|_)([a-z])/g, (_, _separator, letter: string) => letter.toUpperCase());
  const words = `nve_${storage}_words`;
  const entries = Object.entries(layout.fields);
  const fields = entries.map(([name, field]) => {
    const property = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    const { type, load } = unpackField(field, words);
    return { declaration: `${property}: ${type},`, load };
  });
  return /* wgsl */ `
struct ${struct} {
  ${fields.map(field => field.declaration).join('\n  ')}
}

@group(${group}) @binding(${binding}) var<storage, read> ${words}: array<u32>;
${entries.some(([, field]) => field.type === 'unorm8x4') ? UNPACK_RGBA8_WGSL : ''}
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
