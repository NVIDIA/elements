// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { labelOffset } from '../../records/layouts/built-ins.js';

export const labelSourceTexts = new WeakMap<object, readonly string[]>();

export type LabelScaleUnit = 'pixel' | 'world';

export function normalizeLabelScaleUnit(value: unknown): LabelScaleUnit {
  return value === 'world' ? 'world' : 'pixel';
}

export function labelRecordIsValid(records: DataView, byteOffset: number): boolean {
  const scale = records.getFloat32(byteOffset + labelOffset.scale, true);
  const useCurrentColor = records.getUint32(byteOffset + labelOffset['use-current-color'], true);
  return Number.isFinite(scale) && scale > 0 && useCurrentColor <= 1;
}

export function hasVisibleLabelText(text: string): boolean {
  return /[^ \t\r\n]/.test(text);
}
