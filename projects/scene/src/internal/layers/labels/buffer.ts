// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { resolveSceneColor } from '../../color/color.js';
import { readRGBA8, writeRGBA8 } from '../../color/rgba8.js';
import type { RGBA, SceneColor } from '../../color/types.js';
import type { Vec3 } from '../../math/types.js';
import { LABEL, labelOffset } from '../../records/layouts/built-ins.js';
import type * as records from '../../records/packed-record-buffer.js';
import {
  copyVec3,
  MutableVector3View,
  PackedRecordBuffer,
  assertFinite,
  FeatureRecord
} from '../../records/packed-record-buffer.js';
import type { ExternalLabelSource } from '../../records/packed-record-source.js';
import { labelSourceTexts } from './data.js';

export interface LabelInit {
  /** Defaults to the label layer's computed `currentColor`. */
  readonly color?: SceneColor;
  readonly position?: Readonly<Vec3>;
  readonly scale?: number;
  readonly text?: string;
  readonly featureId?: number;
}

export interface Label {
  readonly index: number;
  readonly position: records.MutableVector3;
  get color(): RGBA | 'currentColor';
  set color(value: SceneColor);
  get scale(): number;
  set scale(value: number);
  get text(): string;
  set text(value: string);
  get featureId(): number | undefined;
  set featureId(value: number | undefined);
}

export type LabelSource = LabelBuffer | ExternalLabelSource;

/** Fixed-capacity, mutable storage for packed label records and their text. */
export class LabelBuffer extends PackedRecordBuffer<'label', LabelInit, Label> {
  constructor(options: records.RecordBufferOptions<LabelInit>) {
    const texts: string[] = [];
    super(options, {
      createHandle: handle => new LabelRecord(handle, texts),
      defaultInit: () => ({}),
      initialize(view, bytes, capacity) {
        texts.length = capacity;
        texts.fill('');
        view.setFloat32(labelOffset.scale, 16, true);
        bytes.fill(255, labelOffset.color, labelOffset.color + 4);
        view.setUint32(labelOffset['use-current-color'], 1, true);
      },
      kind: 'label',
      readFeatureId: init => init.featureId,
      stride: LABEL.stride,
      writeRecord(view, offset, init) {
        texts[offset / LABEL.stride] = writeLabel(view, offset, init);
      }
    });
    labelSourceTexts.set(this, texts);
  }
}

function writeLabel(view: DataView, offset: number, init: LabelInit): string {
  const position = copyVec3(init.position ?? [0, 0, 0]);
  position.forEach(assertFinite);
  const scale = init.scale ?? 16;
  assertScale(scale);
  const text = init.text ?? '';
  assertText(text);
  position.forEach((value, component) => view.setFloat32(offset + labelOffset.position + component * 4, value, true));
  view.setFloat32(offset + labelOffset.scale, scale, true);
  writeLabelColor(view, offset, init.color);
  return text;
}

const LABEL_COLOR = {
  offset: 0,
  read(view: DataView, offset: number): RGBA | 'currentColor' {
    return view.getUint32(offset + labelOffset['use-current-color'], true)
      ? 'currentColor'
      : readRGBA8(view, offset + labelOffset.color);
  },
  write: writeLabelColor
};

class LabelRecord extends FeatureRecord<RGBA | 'currentColor'> implements Label {
  readonly position: records.MutableVector3;
  readonly #record: records.RecordHandleOptions;
  readonly #texts: string[];

  constructor(record: records.RecordHandleOptions, texts: string[]) {
    super(record, LABEL_COLOR);
    this.#record = record;
    this.#texts = texts;
    this.position = new MutableVector3View(record, labelOffset.position);
  }

  get scale(): number {
    return this.#record.view.getFloat32(this.#record.offset + labelOffset.scale, true);
  }

  set scale(value: number) {
    assertScale(value);
    this.#record.view.setFloat32(this.#record.offset + labelOffset.scale, value, true);
    this.#record.notifyMutation();
  }

  get text(): string {
    return this.#texts[this.index] ?? '';
  }

  set text(value: string) {
    assertText(value);
    if (value === this.text) return;
    this.#texts[this.index] = value;
    this.#record.notifyMutation();
  }
}

function writeLabelColor(view: DataView, recordOffset: number, value: SceneColor | undefined): void {
  if (value === undefined || isCurrentColor(value)) {
    view.setUint32(recordOffset + labelOffset['use-current-color'], 1, true);
    return;
  }
  const color = resolveSceneColor(value);
  writeRGBA8(view, recordOffset + labelOffset.color, color);
  view.setUint32(recordOffset + labelOffset['use-current-color'], 0, true);
}

function isCurrentColor(value: SceneColor): value is string {
  return typeof value === 'string' && value.trim().toLowerCase() === 'currentcolor';
}

function assertScale(value: number): void {
  assertFinite(value);
  if (value <= 0) throw new RangeError('Label scale must be greater than zero.');
}

function assertText(value: unknown): asserts value is string {
  if (typeof value !== 'string') throw new TypeError('Label text must be a string.');
}
