// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { encodeUnorm8 } from '../../color/rgba8.js';
import type { RGBA } from '../../color/types.js';
import {
  assertLineDimensions,
  assertLineNormal,
  DEFAULT_LINE_NORMAL,
  DEFAULT_LINE_WIDTH,
  type LineVertexStyle
} from '../../layers/lines/style.js';
import { normalizeQuaternion } from '../../math/quaternion.js';
import type { Quaternion, Vec3 } from '../../math/types.js';
import { LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX, markerOffset, vertexOffset, lineOffset } from './built-ins.js';
import { type LayoutDescriptor } from './define-layout.js';

interface MarkerFields extends PointFields {
  orientation?: Quaternion;
  scale?: Vec3;
  outlineColor?: RGBA;
}

interface PointFields {
  position: Vec3;
  color?: RGBA;
}

type LineVertexFields = PointFields & LineVertexStyle;

const IDENTITY: Quaternion = [0, 0, 0, 1];
const DEFAULT_COLOR: RGBA = [1, 1, 1, 1];
const DEFAULT_OUTLINE_COLOR: RGBA = [0, 0, 0, 0];
const DEFAULT_SCALE: Vec3 = [1, 1, 1];
const dataViews = new WeakMap<ArrayBufferView, DataView>();

export function writeMarker(view: ArrayBufferView, index: number, fields: MarkerFields): void {
  const offset = getRecordOffset(view, index, MARKER);
  encodeMarker(getDataView(view), offset, fields);
}

/** Encodes a marker into a record slot whose bounds the caller already checked. */
export function encodeMarker(records: DataView, offset: number, fields: MarkerFields): void {
  writeFloat3(records, offset + markerOffset.position, fields.position);
  writeMarkerQuaternion(records, offset + markerOffset.orientation, fields.orientation);
  writeFloat3(records, offset + markerOffset.scale, fields.scale ?? DEFAULT_SCALE);
  writeColor(records, offset + markerOffset.color, fields.color ?? DEFAULT_COLOR);
  writeColor(records, offset + markerOffset['outline-color'], fields.outlineColor ?? DEFAULT_OUTLINE_COLOR);
}

export function writePoint(view: ArrayBufferView, index: number, fields: PointFields): void {
  encodeVertexPrefix(getRecordView(view, index, POINT), 0, fields);
}

export function writeLineVertex(view: ArrayBufferView, index: number, fields: LineVertexFields): void {
  encodeLineVertex(getRecordView(view, index, LINE_VERTEX), 0, fields);
}

export function encodeLineVertex(record: DataView, offset: number, fields: LineVertexFields): void {
  const style = {
    width: fields.width ?? DEFAULT_LINE_WIDTH,
    dash: fields.dash ?? 0,
    gap: fields.gap ?? 0,
    normal: fields.normal ?? DEFAULT_LINE_NORMAL
  };
  assertLineStyle(style);
  encodeVertexPrefix(record, offset, fields);
  encodeLineStyle(record, offset, style);
}

export function encodeLineStyle(record: DataView, offset: number, style: Required<LineVertexStyle>): void {
  writeFloatTuple(record, offset + lineOffset.normal, style.normal);
  record.setFloat32(offset + lineOffset.width, style.width, true);
  record.setFloat32(offset + lineOffset.dash, style.dash, true);
  record.setFloat32(offset + lineOffset.gap, style.gap, true);
}

export function writeTriangleVertex(view: ArrayBufferView, index: number, fields: PointFields): void {
  encodeVertexPrefix(getRecordView(view, index, TRIANGLE_VERTEX), 0, fields);
}

export function encodeVertexPrefix(record: DataView, offset: number, fields: PointFields): void {
  writeFloatTuple(record, offset + vertexOffset.position, fields.position);
  writeColor(record, offset + vertexOffset.color, fields.color ?? DEFAULT_COLOR);
}

function getRecordView(view: ArrayBufferView, index: number, layout: LayoutDescriptor): DataView {
  const byteOffset = getRecordOffset(view, index, layout);
  return new DataView(view.buffer, view.byteOffset + byteOffset, layout.stride);
}

function getRecordOffset(view: ArrayBufferView, index: number, layout: LayoutDescriptor): number {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError('Record index must be a nonnegative integer.');
  }
  if (!ArrayBuffer.isView(view)) {
    throw new TypeError('Layout helpers require an ArrayBufferView.');
  }

  const byteOffset = index * layout.stride;
  if (!Number.isSafeInteger(byteOffset) || byteOffset + layout.stride > view.byteLength) {
    throw new RangeError('The requested record is outside the provided view.');
  }
  return byteOffset;
}

function getDataView(view: ArrayBufferView): DataView {
  if (view instanceof DataView) return view;
  const cached = dataViews.get(view);
  if (cached) return cached;
  const records = new DataView(view.buffer, view.byteOffset, view.byteLength);
  if (!bufferCanResize(view.buffer)) {
    dataViews.set(view, records);
  }
  return records;
}

function bufferCanResize(buffer: ArrayBufferLike): boolean {
  return Reflect.get(buffer, 'resizable') === true || Reflect.get(buffer, 'growable') === true;
}

function writeFloatTuple(record: DataView, offset: number, values: readonly number[]): void {
  values.forEach((value, index) => {
    assertFinite(value);
    record.setFloat32(offset + index * 4, value, true);
  });
}

function writeFloat3(record: DataView, offset: number, values: readonly number[]): void {
  const x = values[0];
  const y = values[1];
  const z = values[2];
  assertFinite(x);
  assertFinite(y);
  assertFinite(z);
  record.setFloat32(offset, x, true);
  record.setFloat32(offset + 4, y, true);
  record.setFloat32(offset + 8, z, true);
}

export function writeMarkerQuaternion(record: DataView, offset: number, value?: Readonly<Quaternion>): void {
  const components = value === undefined ? IDENTITY : normalizeQuaternion(value);
  record.setFloat32(offset, components[0], true);
  record.setFloat32(offset + 4, components[1], true);
  record.setFloat32(offset + 8, components[2], true);
  record.setFloat32(offset + 12, components[3], true);
}

function writeColor(record: DataView, offset: number, color: readonly number[]): void {
  if (color === DEFAULT_COLOR || color === DEFAULT_OUTLINE_COLOR)
    return record.setUint32(offset, color === DEFAULT_COLOR ? 0xffffffff : 0);
  for (let channel = 0; channel < 4; channel += 1) {
    const value = color[channel];
    assertFinite(value);
    record.setUint8(offset + channel, encodeUnorm8(value));
  }
}

function assertFinite(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError('Numeric layout values must be finite.');
  }
}

function assertLineStyle(fields: Required<LineVertexStyle>): void {
  const { dash, gap, normal, width } = fields;
  [width, dash, gap, ...normal].forEach(assertFinite);
  assertLineDimensions(width, dash, gap);
  assertLineNormal(normal);
}
