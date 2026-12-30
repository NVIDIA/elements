// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/** 'body-dual-source' stays reserved. Assigned geometry takes precedence without a warning. */
export type SceneErrorCode =
  | 'webgpu-unavailable'
  | 'device-lost'
  | 'frame-name-duplicate'
  | 'frame-transform'
  | 'layout-stride-mismatch'
  | 'layout-value-invalid'
  | 'label-text-limit'
  | 'layer-child'
  | 'layer-source-invalid'
  | 'feature-id-map-invalid'
  | 'feature-id-inactive'
  | 'triangles-count'
  | 'lines-count'
  | 'mesh-geometry'
  | 'mesh-texture-without-uvs'
  | 'mesh-texture-capture'
  | 'mesh-src'
  | 'mesh-part'
  | 'mesh-property-inactive'
  | 'heightfield-grid'
  | 'polygon-geometry'
  | 'shape-type'
  | 'camera-slot-conflict'
  | 'camera-range'
  | 'frame-unresolved'
  | 'camera-property-inactive'
  | 'joint-connection'
  | 'joint-type'
  | 'joint-axis'
  | 'joint-value'
  | 'joint-limit'
  | 'joint-mimic'
  | 'frame-name'
  | 'model-joint'
  | 'model-name'
  | 'body-dual-source';

export interface SceneErrorDetail {
  readonly code: SceneErrorCode;
  readonly element: Element;
  readonly message: string;
  readonly severity: 'error' | 'warning';
}
