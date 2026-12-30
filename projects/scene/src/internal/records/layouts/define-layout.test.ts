// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { getFieldOffset } from '../../../../test/fixtures/playback/scene-fixture.js';
import { LABEL_GLYPH_LAYOUT } from '../../layers/labels/limits.js';
import { LABEL, LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX } from './built-ins.js';
import { FIELD_BYTE_WIDTHS, packed } from './define-layout.js';

describe(packed.name, () => {
  it('should define and deeply freeze immutable layout metadata', () => {
    const { layout } = packed('test.freeze', { value: 'f32x2' });

    expect(layout).toEqual({
      name: 'test.freeze',
      stride: 8,
      fields: { value: { type: 'f32x2', offset: 0 } }
    });
    expect(Object.isFrozen(layout)).toBe(true);
    expect(Object.isFrozen(layout.fields)).toBe(true);
    expect(Object.isFrozen(layout.fields.value)).toBe(true);
  });

  it('derives contiguous offsets and stride from the ordered field widths', () => {
    const { layout, offsets } = packed('test.all-fields', {
      id: 'u32',
      uv: 'f32x2',
      position: 'f32x3',
      orientation: 'f32x4',
      color: 'unorm8x4',
      width: 'f32'
    });
    expect(offsets).toEqual({ id: 0, uv: 4, position: 12, orientation: 24, color: 40, width: 44 });
    expect(layout.stride).toBe(48);
    expect(Object.isFrozen(offsets)).toBe(true);
  });

  it.each([
    ['uppercase', 'Test.layout'],
    ['leading number', '1test.layout'],
    ['underscore', 'test_layout'],
    ['empty', '']
  ])('should reject an invalid %s layout name', (_, name) => {
    expect(() => packed(name, { value: 'f32' })).toThrow(TypeError);
  });

  it.each(['Bad', '1field', 'bad_field', ''])('should reject invalid field name %s', name => {
    expect(() => packed(`test.field-name-${name.length}`, { [name]: 'f32' })).toThrow(TypeError);
  });

  it.each([null, [], 'field'])('should reject fields that are not records', fields => {
    expect(() => packed('test.fields-record', fields as never)).toThrow(TypeError);
  });

  it('should reject an empty field record', () => {
    expect(() => packed('test.empty-fields', {})).toThrow(TypeError);
  });

  it.each([null, {}, ['f32'], { type: 'f16', offset: 0 }, { type: 1, offset: 0 }])(
    'should reject unsupported field specification %j',
    field => {
      expect(() => packed('test.field-type', { value: field as never })).toThrow(TypeError);
    }
  );

  it('should expose every normative field byte width', () => {
    expect(FIELD_BYTE_WIDTHS).toEqual({ f32: 4, f32x2: 8, f32x3: 12, f32x4: 16, u32: 4, unorm8x4: 4 });
  });

  it('should resolve field offsets and reject missing fields', () => {
    const { layout } = packed('test.field-offset', { first: 'u32', value: 'f32' });

    expect(getFieldOffset(layout, 'value')).toBe(4);
    expect(() => getFieldOffset(layout, 'missing')).toThrow(
      new Error('Missing missing field in Scene layout test.field-offset.')
    );
  });
});

describe('built-in layouts', () => {
  it('should match the glyph byte table', () => {
    expect(LABEL_GLYPH_LAYOUT).toEqual({
      name: 'nve.label-glyph',
      stride: 36,
      fields: {
        'label-index': { type: 'u32', offset: 0 },
        xy: { type: 'f32x2', offset: 4 },
        size: { type: 'f32x2', offset: 12 },
        uv1: { type: 'f32x2', offset: 20 },
        uv2: { type: 'f32x2', offset: 28 }
      }
    });
  });

  it('should match the label byte table', () => {
    expect(LABEL).toEqual({
      name: 'nve.label',
      stride: 24,
      fields: {
        position: { type: 'f32x3', offset: 0 },
        scale: { type: 'f32', offset: 12 },
        color: { type: 'unorm8x4', offset: 16 },
        'use-current-color': { type: 'u32', offset: 20 }
      }
    });
  });

  it('should match the marker byte table', () => {
    expect(MARKER).toEqual({
      name: 'nve.marker',
      stride: 48,
      fields: {
        position: { type: 'f32x3', offset: 0 },
        orientation: { type: 'f32x4', offset: 12 },
        scale: { type: 'f32x3', offset: 28 },
        color: { type: 'unorm8x4', offset: 40 },
        'outline-color': { type: 'unorm8x4', offset: 44 }
      }
    });
  });

  it.each([
    [POINT, 'nve.point'],
    [TRIANGLE_VERTEX, 'nve.triangle-vertex']
  ])('should match the 16-byte vertex table for %s', (layout, name) => {
    expect(layout).toEqual({
      name,
      stride: 16,
      fields: { position: { type: 'f32x3', offset: 0 }, color: { type: 'unorm8x4', offset: 12 } }
    });
  });

  it('should match the enriched line vertex byte table', () => {
    expect(LINE_VERTEX).toEqual({
      name: 'nve.line-vertex',
      stride: 40,
      fields: {
        position: { type: 'f32x3', offset: 0 },
        color: { type: 'unorm8x4', offset: 12 },
        normal: { type: 'f32x3', offset: 16 },
        width: { type: 'f32', offset: 28 },
        dash: { type: 'f32', offset: 32 },
        gap: { type: 'f32', offset: 36 }
      }
    });
  });
});
