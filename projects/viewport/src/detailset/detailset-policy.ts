// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { DetailsetDetailLevel } from './detailset-context.js';

export type DetailsetThresholds = readonly [number, number];

export function parseDetailsetThresholds(source: string): DetailsetThresholds {
  const values = source.trim().split(/\s+/).map(Number);
  const low = values[0];
  const high = values[1];
  return values.length === 2 &&
    low !== undefined &&
    high !== undefined &&
    Number.isFinite(low) &&
    Number.isFinite(high) &&
    low > 0 &&
    high > low
    ? [low, high]
    : [0.25, 0.5];
}

export function chooseDetailsetDetail(scale: number, thresholds: DetailsetThresholds): DetailsetDetailLevel {
  return scale < thresholds[0] ? 'overview' : scale < thresholds[1] ? 'reduced' : 'full';
}
