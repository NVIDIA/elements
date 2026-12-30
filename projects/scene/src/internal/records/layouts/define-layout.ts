// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export type FieldType = 'f32' | 'f32x2' | 'f32x3' | 'f32x4' | 'u32' | 'unorm8x4';

export interface FieldSpec {
  type: FieldType;
  offset: number;
}

export interface LayoutDescriptor {
  readonly name: string;
  readonly stride: number;
  readonly fields: Readonly<Record<string, Readonly<FieldSpec>>>;
}

export const FIELD_BYTE_WIDTHS: Readonly<Record<FieldType, number>> = Object.freeze({
  f32: 4,
  f32x2: 8,
  f32x3: 12,
  f32x4: 16,
  u32: 4,
  unorm8x4: 4
});

const NAME_PATTERN = /^[a-z][a-z0-9.-]*$/;

/** Canonical records have no gaps. Field order fixes every offset and the final stride. */
export function packed<Fields extends Record<string, FieldType>>(name: string, fields: Fields) {
  if (typeof name !== 'string' || !NAME_PATTERN.test(name)) throw new TypeError('Invalid layout name.');
  const specs: Record<string, FieldSpec> = {};
  const offsets: Record<string, number> = {};
  let stride = 0;
  for (const [key, type] of Object.entries(fields)) {
    if (!NAME_PATTERN.test(key) || typeof type !== 'string' || !Object.hasOwn(FIELD_BYTE_WIDTHS, type))
      throw new TypeError('Invalid layout field.');
    specs[key] = Object.freeze({ type, offset: stride });
    offsets[key] = stride;
    stride += FIELD_BYTE_WIDTHS[type];
  }
  if (!stride) throw new TypeError('A layout must define at least one field.');
  const layout: LayoutDescriptor = Object.freeze({ name, stride, fields: Object.freeze(specs) });
  return { layout, offsets: Object.freeze(offsets) as Readonly<Record<keyof Fields, number>> };
}
