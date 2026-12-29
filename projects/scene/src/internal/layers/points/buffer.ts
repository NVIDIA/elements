// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { getSceneFeatureId, setSceneFeatureId } from '../../interaction/feature-ids.js';
import { POINT } from '../../records/layouts/built-ins.js';
import { writePoint } from '../../records/layouts/codecs.js';
import {
  PackedRecordBuffer,
  type RecordBufferOptions,
  type RecordHandleOptions
} from '../../records/packed-record-buffer.js';
import type { ExternalPointSource } from '../../records/packed-record-source.js';
import {
  type Vertex,
  type VertexInit,
  VertexRecord,
  vertexFields,
  initializeVertices
} from '../../records/vertex-record.js';

export interface PointInit extends VertexInit {
  readonly featureId?: number;
}

export interface Point extends Vertex {
  get featureId(): number | undefined;
  set featureId(value: number | undefined);
}

export type PointSource = PointBuffer | ExternalPointSource;

/** Fixed-capacity, mutable storage for packed point records. */
export class PointBuffer extends PackedRecordBuffer<'point', PointInit, Point> {
  constructor(options: RecordBufferOptions<PointInit>) {
    super({
      buffer: options,
      createHandle: handleOptions => new PointRecord(handleOptions),
      defaultInit: () => ({}),
      initialize: initializeVertices,
      kind: 'point',
      readFeatureId: init => init.featureId,
      stride: POINT.stride,
      writeRecord
    });
  }
}

function writeRecord(bytes: Uint8Array, index: number, init: PointInit): void {
  writePoint(bytes, index, vertexFields(init));
}

class PointRecord extends VertexRecord implements Point {
  readonly #featureIdSource: object;
  constructor(options: RecordHandleOptions) {
    super(options);
    this.#featureIdSource = options.featureIdSource;
  }

  get featureId(): number | undefined {
    return getSceneFeatureId(this.#featureIdSource, this.index);
  }

  set featureId(value: number | undefined) {
    setSceneFeatureId(this.#featureIdSource, this.index, value);
  }
}
