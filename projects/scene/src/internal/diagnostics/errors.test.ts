// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, expectTypeOf, it } from 'vitest';

import type { SceneErrorCode, SceneErrorDetail } from '../../index.js';

const codes = [
  'webgpu-unavailable',
  'device-lost',
  'frame-name-duplicate',
  'frame-transform',
  'layout-stride-mismatch',
  'layout-value-invalid',
  'label-text-limit',
  'layer-child',
  'layer-source-invalid',
  'feature-id-map-invalid',
  'feature-id-inactive',
  'triangles-count',
  'lines-count',
  'mesh-geometry',
  'mesh-texture-without-uvs',
  'mesh-texture-capture',
  'mesh-src',
  'mesh-part',
  'mesh-property-inactive',
  'heightfield-grid',
  'polygon-geometry',
  'body-dual-source',
  'shape-type',
  'camera-slot-conflict',
  'camera-range',
  'frame-unresolved',
  'camera-property-inactive',
  'joint-connection',
  'joint-type',
  'joint-axis',
  'joint-value',
  'joint-limit',
  'joint-mimic',
  'frame-name',
  'model-joint',
  'model-name'
] as const;

it('preserves the public diagnostic codes across internal registration changes', () => {
  expectTypeOf<SceneErrorDetail['code']>().toEqualTypeOf<SceneErrorCode>();
  expectTypeOf<SceneErrorCode>().toEqualTypeOf<(typeof codes)[number]>();
  expect(new Set(codes).size).toBe(codes.length);
  for (const code of codes) expect(code).toMatch(/^[a-z]+(?:-[a-z]+)+$/);
});
