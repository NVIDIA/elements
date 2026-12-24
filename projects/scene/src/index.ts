// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

// utilities
export { LABEL, LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX } from './internal/records/layouts/built-ins.js';
export { MarkerBuffer } from './internal/layers/markers/buffer.js';
export { compileShapes, type BodyShape } from './internal/layers/body/compile.js';
export {
  decodeGeometry,
  loadGeometry,
  type DecodeGeometryOptions,
  type LoadGeometryOptions
} from './internal/layers/body/load.js';
export {
  registerGeometryDecoder,
  type GeometryDecoderLoader,
  type GeometryDecoderModule,
  type GeometryDecoderOptions,
  type SceneGeometryFormat
} from './internal/layers/body/decoders.js';
export { quaternionFromRpy } from './internal/math/quaternion.js';
export { createLookAtPose } from './internal/composition/camera/math.js';
export {
  createViewportProjection,
  type SceneProjectedPoint,
  type SceneViewportPoint,
  type SceneViewportProjection
} from './internal/composition/camera/viewport.js';

// types
export type { FieldSpec, FieldType, LayoutDescriptor } from './internal/records/layouts/define-layout.js';
export type { Marker, MarkerInit, MarkerSource } from './internal/layers/markers/buffer.js';
export type { Label, LabelInit, LabelSource } from './internal/layers/labels/buffer.js';
export type { LineVertex, LineVertexInit, LineVertexSource, LineVertexStyle } from './internal/layers/lines/buffer.js';
export type { Point, PointInit, PointSource } from './internal/layers/points/buffer.js';
export type {
  MutableQuaternion,
  MutableVector3,
  RecordBufferOptions
} from './internal/records/packed-record-buffer.js';
export type { SceneColor } from './internal/color/types.js';
export type { SceneMarkerPublishOptions, ScenePublishOptions } from './internal/records/packed-record-source.js';
export type { TriangleVertex, TriangleVertexInit, TriangleVertexSource } from './internal/layers/triangles/buffer.js';
export type {
  SceneClick,
  ScenePickHit,
  ScenePickTarget,
  ScenePointerEnter,
  ScenePointerLeave
} from './internal/interaction/picking/routing.js';
export type { SceneInteractionTarget } from './internal/interaction/target.js';
export type { SceneFeatureIdMap, SceneFeatureIds } from './internal/interaction/feature-ids.js';
export type { SceneErrorCode, SceneErrorDetail } from './internal/diagnostics/errors.js';
export type {
  SceneCameraChangeSource,
  SceneCameraProjection,
  SceneCameraState,
  SceneCameraChangeDetail
} from './internal/composition/camera/math.js';
export type { Mat4, Quaternion, ScenePose, Vec3 } from './internal/math/types.js';
export type { SceneViewport } from './internal/math/projection.js';
export type { SceneBounds } from './internal/math/bounds.js';
export type { SceneBoundsQueryOptions } from './internal/composition/scene/bounds.js';
export type { SceneCameraFitOptions } from './internal/composition/camera/fit.js';
export type { SceneShading } from './internal/rendering/lighting.js';
export type { RGBA } from './internal/color/types.js';

export const VERSION = '0.0.0';
