// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { packed } from './define-layout.js';

export const { layout: MARKER, offsets: markerOffset } = packed('nve.marker', {
  position: 'f32x3',
  orientation: 'f32x4',
  scale: 'f32x3',
  color: 'unorm8x4',
  'outline-color': 'unorm8x4'
});

const vertexFields = { position: 'f32x3', color: 'unorm8x4' } as const;
export const { layout: POINT, offsets: vertexOffset } = packed('nve.point', vertexFields);
export const { layout: TRIANGLE_VERTEX } = packed('nve.triangle-vertex', vertexFields);

export const { layout: LABEL, offsets: labelOffset } = packed('nve.label', {
  position: 'f32x3',
  scale: 'f32',
  color: 'unorm8x4',
  'use-current-color': 'u32'
});

export const { layout: LINE_VERTEX, offsets: lineOffset } = packed('nve.line-vertex', {
  ...vertexFields,
  normal: 'f32x3',
  width: 'f32',
  dash: 'f32',
  gap: 'f32'
});
