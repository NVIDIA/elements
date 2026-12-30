// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { LineTopology } from '../../algorithms/line-topology.js';
import { LINE_VERTEX, lineOffset } from '../../records/layouts/built-ins.js';
import { INVALID_RECORD, OPAQUE_RECORD, TRANSPARENT_RECORD } from '../../records/storage.js';
import { lineDimensionsAreValid, lineNormalIsValid } from './style.js';

export type { LineTopology } from '../../algorithms/line-topology.js';

/** Decorative segments use screen-space widths and stay out of the pick pass. */
export const REFERENCE_LINES = {
  kind: 'line',
  layout: LINE_VERTEX,
  pickable: false,
  topology: 'segments',
  widthUnit: 'pixel'
} as const;

export type LineWidthUnit = 'pixel' | 'world';

export function normalizeLineTopology(value: unknown): LineTopology {
  return value === 'loop' || value === 'segments' ? value : 'strip';
}

export function normalizeLineWidthUnit(value: unknown): LineWidthUnit {
  return value === 'pixel' ? 'pixel' : 'world';
}

export function lineRecordFlags(records: DataView, byteOffset = 0): number {
  const width = records.getFloat32(byteOffset + lineOffset.width, true);
  const dash = records.getFloat32(byteOffset + lineOffset.dash, true);
  const gap = records.getFloat32(byteOffset + lineOffset.gap, true);
  const normalX = records.getFloat32(byteOffset + lineOffset.normal, true);
  const normalY = records.getFloat32(byteOffset + lineOffset.normal + 4, true);
  const normalZ = records.getFloat32(byteOffset + lineOffset.normal + 8, true);
  const valid = lineDimensionsAreValid(width, dash, gap) && lineNormalIsValid(normalX, normalY, normalZ);
  const alpha = width > 0 ? records.getUint8(byteOffset + lineOffset.color + 3) : 0;
  const passes = alpha === 255 ? OPAQUE_RECORD : alpha > 0 ? TRANSPARENT_RECORD : 0;
  return valid ? passes : passes | INVALID_RECORD;
}
