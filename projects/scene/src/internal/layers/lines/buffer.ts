// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Vec3 } from '../../math/types.js';
import { LINE_VERTEX, lineOffset } from '../../records/layouts/built-ins.js';
import { encodeLineStyle, encodeLineVertex } from '../../records/layouts/codecs.js';
import type * as records from '../../records/packed-record-buffer.js';
import { PackedRecordBuffer, copyVec3, MutableVector3View, assertFinite } from '../../records/packed-record-buffer.js';
import type { ExternalLineVertexSource } from '../../records/packed-record-source.js';
import { type Vertex, type VertexInit, VertexRecord, vertexFields } from '../../records/vertex-record.js';
import { assertLineDimensions, assertLineNormal, DEFAULT_LINE_NORMAL, type LineVertexStyle } from './style.js';

export type { LineVertexStyle };

export interface LineVertexInit extends LineVertexStyle, VertexInit {}

export interface LineVertex extends Vertex {
  readonly normal: records.MutableVector3;
  get width(): number;
  set width(value: number);
  get dash(): number;
  set dash(value: number);
  get gap(): number;
  set gap(value: number);
  setStyle(style: LineVertexStyle): this;
}

export type LineVertexSource = LineVertexBuffer | ExternalLineVertexSource;

/** Fixed-capacity, mutable storage for packed line vertex records. */
export class LineVertexBuffer extends PackedRecordBuffer<'line-vertex', LineVertexInit, LineVertex> {
  constructor(options: records.RecordBufferOptions<LineVertexInit>) {
    super(options, {
      createHandle: handle => new LineVertexRecord(handle),
      defaultInit: () => ({}),
      kind: 'line-vertex',
      stride: LINE_VERTEX.stride,
      writeRecord
    });
  }
}

function writeRecord(view: DataView, offset: number, init: LineVertexInit): void {
  encodeLineVertex(view, offset, {
    ...vertexFields(init),
    normal: copyVec3(init.normal ?? DEFAULT_LINE_NORMAL),
    width: init.width,
    dash: init.dash,
    gap: init.gap
  });
}

class LineVertexRecord extends VertexRecord implements LineVertex {
  readonly normal: records.MutableVector3;

  readonly #record: records.RecordHandleOptions;

  constructor(options: records.RecordHandleOptions) {
    super(options);
    this.#record = options;
    this.normal = new MutableVector3View(options, lineOffset.normal, assertNonzeroNormal);
  }

  get width(): number {
    return this.#record.view.getFloat32(this.#record.offset + lineOffset.width, true);
  }

  set width(value: number) {
    this.setStyle({ width: value });
  }

  get dash(): number {
    return this.#record.view.getFloat32(this.#record.offset + lineOffset.dash, true);
  }

  set dash(value: number) {
    this.setStyle({ dash: value });
  }

  get gap(): number {
    return this.#record.view.getFloat32(this.#record.offset + lineOffset.gap, true);
  }

  set gap(value: number) {
    this.setStyle({ gap: value });
  }

  setStyle(style: LineVertexStyle): this {
    const next = {
      normal: copyVec3(style.normal ?? this.normal.toArray()),
      width: style.width ?? this.width,
      dash: style.dash ?? this.dash,
      gap: style.gap ?? this.gap
    };
    assertLineStyle(next);
    encodeLineStyle(this.#record.view, this.#record.offset, next);
    this.#record.notifyMutation();
    return this;
  }
}

function assertLineStyle(style: Required<LineVertexStyle>): void {
  const { dash, gap, normal, width } = style;
  assertFinite(width);
  assertFinite(dash);
  assertFinite(gap);
  assertNonzeroNormal(normal);
  assertLineDimensions(width, dash, gap);
}

function assertNonzeroNormal(normal: Readonly<Vec3>): void {
  normal.forEach(assertFinite);
  assertLineNormal(normal);
}
