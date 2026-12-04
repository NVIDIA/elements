// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { DetailLevel } from './detailset.js';

type Thresholds = readonly [overview: number, reduced: number];

const DEFAULT_THRESHOLDS: Thresholds = [0.25, 0.5];

export function getThresholds(overview: number, reduced: number): Thresholds {
  if (!Number.isFinite(overview) || !Number.isFinite(reduced)) return DEFAULT_THRESHOLDS;

  if (overview <= 0 || reduced <= overview) return DEFAULT_THRESHOLDS;
  return [overview, reduced];
}

export function getDetailLevel(scale: number, [overview, reduced]: Thresholds): DetailLevel {
  if (scale < overview) return 'overview';
  if (scale < reduced) return 'reduced';
  return 'full';
}
