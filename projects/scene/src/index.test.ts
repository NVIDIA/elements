// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
/// <reference types="vite/client" />

import { describe, expect, expectTypeOf, it } from 'vitest';

import { ArrowBuffer, SceneArrows, type ArrowSource } from '@nvidia-elements/scene/arrows';
import { SceneAxes } from '@nvidia-elements/scene/axes';
import { SceneBody, SceneShape, type BodyInstanceSource } from '@nvidia-elements/scene/body';
import { SceneCamera } from '@nvidia-elements/scene/camera';
import { ConeBuffer, SceneCones } from '@nvidia-elements/scene/cones';
import { CubeBuffer, SceneCubes, type CubeSource } from '@nvidia-elements/scene/cubes';
import { CylinderBuffer, SceneCylinders } from '@nvidia-elements/scene/cylinders';
import { SceneFrame } from '@nvidia-elements/scene/frame';
import { SceneGridlines } from '@nvidia-elements/scene/gridlines';
import { SceneHeightfield } from '@nvidia-elements/scene/heightfield';
import { SceneJoint } from '@nvidia-elements/scene/joint';
import { LabelBuffer, SceneLabels } from '@nvidia-elements/scene/labels';
import { LineVertexBuffer, SceneLines } from '@nvidia-elements/scene/lines';
import { SceneMesh, type SceneMeshGeometry, type SceneTextureCaptureResult } from '@nvidia-elements/scene/mesh';
import { SceneModel } from '@nvidia-elements/scene/model';
import { PointBuffer, ScenePoints } from '@nvidia-elements/scene/points';
import {
  ScenePolygon,
  type PolygonInstanceSource,
  type PolygonGeometry,
  type PolygonPoint,
  type PolygonRing
} from '@nvidia-elements/scene/polygon';
import { PyramidBuffer, ScenePyramids } from '@nvidia-elements/scene/pyramids';
import {
  Scene,
  type SceneClientPoint,
  type SceneClientPointOptions,
  type SceneEventMap,
  type SceneRay
} from '@nvidia-elements/scene/scene';
import { SceneSpheres, SphereBuffer } from '@nvidia-elements/scene/spheres';
import { SceneTriangles, TriangleVertexBuffer } from '@nvidia-elements/scene/triangles';

import type {
  SceneCameraChangeDetail,
  SceneCameraState,
  SceneClick,
  SceneErrorDetail,
  ScenePose,
  FieldSpec,
  FieldType,
  LayoutDescriptor,
  Label,
  LabelInit,
  LabelSource,
  LineVertexSource,
  MarkerSource,
  Marker,
  MarkerInit,
  Mat4,
  PointSource,
  Point,
  PointInit,
  Quaternion,
  RGBA,
  SceneFeatureIdMap,
  SceneFeatureIds,
  SceneMarkerPublishOptions,
  ScenePickHit,
  ScenePickTarget,
  ScenePointerEnter,
  ScenePointerLeave,
  ScenePublishOptions,
  TriangleVertexSource,
  Vec3
} from './index.js';
import { LINE_VERTEX, LABEL, MARKER, MarkerBuffer, POINT, TRIANGLE_VERTEX, VERSION } from './index.js';

const scenePackage = await import('./index.js');

type RootModule = typeof scenePackage;
type HasPublicScene = 'Scene' extends keyof RootModule ? true : false;
type HasPublicDefineLayout = 'defineLayout' extends keyof RootModule ? true : false;
type HasPublicCreatePointSource = 'createPointSource' extends keyof RootModule ? true : false;
type PointSourceIsMarkerSource = PointSource extends MarkerSource ? true : false;
type RawMarkerSourceIsAccepted = Uint8Array extends MarkerSource ? true : false;
type SceneCameraHasHeight = 'height' extends keyof SceneCamera ? true : false;
type SceneCameraHasFovy = 'fovy' extends keyof SceneCamera ? true : false;
type SceneCameraHasMode = 'mode' extends keyof SceneCamera ? true : false;
type SceneCameraHasPhi = 'phi' extends keyof SceneCamera ? true : false;
type SceneCameraHasTheta = 'theta' extends keyof SceneCamera ? true : false;
type SceneHitHasInstanceIndex = 'instanceIndex' extends keyof ScenePickHit ? true : false;
type SceneLabelsHasStale = 'stale' extends keyof SceneLabels ? true : false;
type SceneMeshGeometryArrayKey = Extract<'colors' | 'indices' | 'normals' | 'positions' | 'uvs', keyof SceneMesh>;
type SceneBodyHasSetGeometry = 'setGeometry' extends keyof SceneBody ? true : false;
type SceneHeightfieldHasSetGrid = 'setGrid' extends keyof SceneHeightfield ? true : false;
type SceneMeshHasSetGeometry = 'setGeometry' extends keyof SceneMesh ? true : false;
type SceneMeshHasTexture = 'texture' extends keyof SceneMesh ? true : false;
type MarkerBufferHasBytes = 'bytes' extends keyof MarkerBuffer ? true : false;
type MarkerBufferHasCommit = 'commit' extends keyof MarkerBuffer ? true : false;
type SceneCubesHasCommit = 'commit' extends keyof SceneCubes ? true : false;
type SceneFrameHasSetTransform = 'setTransform' extends keyof SceneFrame ? true : false;
type SceneFrameHasTransform = 'transform' extends keyof SceneFrame ? true : false;
type SceneLinesHasInstances = 'instances' extends keyof SceneLines ? true : false;
type SceneLinesHasVertices = 'vertices' extends keyof SceneLines ? true : false;
type PublicFeatureIdLayer =
  | SceneArrows
  | SceneAxes
  | SceneCones
  | SceneCubes
  | SceneCylinders
  | SceneGridlines
  | SceneLabels
  | SceneLines
  | SceneMesh
  | SceneBody
  | ScenePoints
  | ScenePolygon
  | ScenePyramids
  | SceneSpheres
  | SceneTriangles;
type LayerWithFeatureIds<Layer> = Layer extends unknown ? ('featureIds' extends keyof Layer ? Layer : never) : never;
type InstanceTarget = Extract<ScenePickTarget, { kind: 'instance' }>;
type LabelTarget = Extract<ScenePickTarget, { kind: 'label' }>;
type PointTarget = Extract<ScenePickTarget, { kind: 'point' }>;
type SegmentTarget = Extract<ScenePickTarget, { kind: 'segment' }>;
type SurfaceTarget = Extract<ScenePickTarget, { kind: 'surface' }>;
type TriangleTarget = Extract<ScenePickTarget, { kind: 'triangle' }>;
type SurfaceTargetHasIndex = 'index' extends keyof SurfaceTarget ? true : false;

const expectedLayoutRuntimeExports = ['LABEL', 'LINE_VERTEX', 'MARKER', 'POINT', 'TRIANGLE_VERTEX'] as const;

const rootUtilityRuntimeExports = [
  'compileShapes',
  'createLookAtPose',
  'createViewportProjection',
  'decodeGeometry',
  'loadGeometry',
  'quaternionFromRpy',
  'registerGeometryDecoder'
] as const;

const internalLayoutRuntimeExports = [
  'FIELD_BYTE_WIDTHS',
  'defineLayout',
  'readLineVertex',
  'readMarker',
  'readPoint',
  'readTriangleVertex',
  'writeLineVertex',
  'writeMarker',
  'writePoint',
  'writeTriangleVertex'
] as const;

const internalMathRuntimeExports = [
  'DEFAULT_CAMERA_STATE',
  'IDENTITY_QUATERNION',
  'applyOrbitDrag',
  'applyOrbitKey',
  'applyOrbitWheel',
  'assertCameraState',
  'cameraEye',
  'clampOrbit',
  'composeMat4',
  'copyCameraState',
  'createCameraViewProjection',
  'createOrthographicMatrix',
  'createPerspectiveMatrix',
  'identityMat4',
  'multiplyMat4',
  'multiplyQuaternions',
  'normalizeQuaternion',
  'pinchDistance',
  'transformPointMat4'
] as const;

const internalRecordSourceRuntimeExports = [
  'createLabelSource',
  'createLineVertexSource',
  'createMarkerSource',
  'createPointSource',
  'createTriangleVertexSource'
] as const;

const componentEntrypointRuntimeExports = [
  'LabelBuffer',
  'LineVertexBuffer',
  'PointBuffer',
  'Scene',
  'SceneArrows',
  'SceneAxes',
  'SceneCamera',
  'SceneCones',
  'SceneCubes',
  'SceneCylinders',
  'SceneFrame',
  'SceneGridlines',
  'SceneHeightfield',
  'SceneModel',
  'SceneJoint',
  'SceneLabels',
  'SceneLines',
  'SceneMesh',
  'SceneBody',
  'SceneShape',
  'ScenePoints',
  'ScenePolygon',
  'ScenePyramids',
  'SceneSpheres',
  'SceneTriangles',
  'TriangleVertexBuffer'
] as const;

describe('@nvidia-elements/scene', () => {
  it('should export VERSION', () => {
    expect(VERSION).toBe('0.0.0');
  });

  it('should export element classes from standalone entrypoints without registration side effects', () => {
    expect(Scene.metadata.tag).toBe('nve-scene');
    expect(SceneArrows.metadata.tag).toBe('nve-scene-arrows');
    expect(SceneAxes.metadata.tag).toBe('nve-scene-axes');
    expect(SceneCamera.metadata.tag).toBe('nve-scene-camera');
    expect(SceneFrame.metadata.tag).toBe('nve-scene-frame');
    expect(SceneGridlines.metadata.tag).toBe('nve-scene-gridlines');
    expect(SceneHeightfield.metadata.tag).toBe('nve-scene-heightfield');
    expect(SceneLabels.metadata.tag).toBe('nve-scene-labels');
    expect(SceneMesh.metadata.tag).toBe('nve-scene-mesh');
    expect(SceneBody.metadata.tag).toBe('nve-scene-body');
    expect(SceneShape.metadata.tag).toBe('nve-scene-shape');
    expect(ScenePolygon.metadata.tag).toBe('nve-scene-polygon');
    expect(ScenePyramids.metadata.tag).toBe('nve-scene-pyramids');
    for (const element of [
      SceneArrows,
      SceneCones,
      SceneCubes,
      SceneCylinders,
      SceneMesh,
      SceneBody,
      ScenePolygon,
      ScenePyramids,
      SceneSpheres
    ]) {
      expect(element.layout).toBe(MARKER);
    }
    expect(SceneModel.metadata.tag).toBe('nve-scene-model');
    expect(SceneJoint.metadata.tag).toBe('nve-scene-joint');
    expect(SceneLabels.layout).toBe(LABEL);
    expect(SceneLines.layout).toBe(LINE_VERTEX);
    expect(ScenePoints.layout).toBe(POINT);
    expect(SceneTriangles.layout).toBe(TRIANGLE_VERTEX);
  });

  it('should expose the polygon registration entrypoint', async () => {
    await import('@nvidia-elements/scene/polygon/define.js');
    expect(customElements.get(ScenePolygon.metadata.tag)).toBe(ScenePolygon);
  });

  it('should export the public layout API', () => {
    const markers = new MarkerBuffer({ capacity: 2 });
    const marker = markers.add({ position: [1, 2, 3] });

    expect({ LABEL, LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX }).toEqual({
      LABEL: {
        fields: {
          color: { offset: 16, type: 'unorm8x4' },
          position: { offset: 0, type: 'f32x3' },
          scale: { offset: 12, type: 'f32' },
          'use-current-color': { offset: 20, type: 'u32' }
        },
        name: 'nve.label',
        stride: 24
      },
      LINE_VERTEX: {
        fields: {
          color: { offset: 12, type: 'unorm8x4' },
          dash: { offset: 32, type: 'f32' },
          gap: { offset: 36, type: 'f32' },
          normal: { offset: 16, type: 'f32x3' },
          position: { offset: 0, type: 'f32x3' },
          width: { offset: 28, type: 'f32' }
        },
        name: 'nve.line-vertex',
        stride: 40
      },
      MARKER: {
        fields: {
          color: { offset: 40, type: 'unorm8x4' },
          orientation: { offset: 12, type: 'f32x4' },
          'outline-color': { offset: 44, type: 'unorm8x4' },
          position: { offset: 0, type: 'f32x3' },
          scale: { offset: 28, type: 'f32x3' }
        },
        name: 'nve.marker',
        stride: 48
      },
      POINT: {
        fields: {
          color: { offset: 12, type: 'unorm8x4' },
          position: { offset: 0, type: 'f32x3' }
        },
        name: 'nve.point',
        stride: 16
      },
      TRIANGLE_VERTEX: {
        fields: {
          color: { offset: 12, type: 'unorm8x4' },
          position: { offset: 0, type: 'f32x3' }
        },
        name: 'nve.triangle-vertex',
        stride: 16
      }
    });
    for (const layout of [LABEL, LINE_VERTEX, MARKER, POINT, TRIANGLE_VERTEX]) {
      expect(Object.isFrozen(layout)).toBe(true);
      expect(Object.isFrozen(layout.fields)).toBe(true);
      for (const field of Object.values(layout.fields)) {
        expect(Object.isFrozen(field)).toBe(true);
      }
    }
    expect(marker.position.z).toBe(3);
    const labels = new LabelBuffer({ capacity: 1 });
    labels.add({ position: [1, 2, 3], scale: 18, text: 'sensor' });
    expect(labels.at(0).text).toBe('sensor');
    expect(markers.mutableBytes).toHaveLength(MARKER.stride * 2);
    expect(new PointBuffer({ capacity: 2 }).mutableBytes).toHaveLength(POINT.stride * 2);
    expect(new LineVertexBuffer({ capacity: 2 }).mutableBytes).toHaveLength(LINE_VERTEX.stride * 2);
    expect(new TriangleVertexBuffer({ capacity: 3 }).mutableBytes).toHaveLength(TRIANGLE_VERTEX.stride * 3);
    expect('commit' in markers).toBe(false);
    expect('commit' in SceneCubes.prototype).toBe(false);
    expect('height' in SceneCamera.prototype).toBe(false);
    expect('setTransform' in SceneFrame.prototype).toBe(false);
    expect('texture' in SceneMesh.prototype).toBe(false);
  });

  it('rejects a missing angle in a roll, pitch, and yaw tuple', () => {
    const angles: [number, number, number] = [0, 0, 0];
    Reflect.deleteProperty(angles, 1);
    expect(() => scenePackage.quaternionFromRpy(angles)).toThrow(TypeError);
  });

  it('exports utility functions from the root entrypoint only', () => {
    for (const name of rootUtilityRuntimeExports) expect(scenePackage).toHaveProperty(name);
    const entrypoints = import.meta.glob<Record<string, unknown>>('./*/index.ts', { eager: true });
    expect(Object.keys(entrypoints).length).toBeGreaterThan(20);
    for (const [path, entrypoint] of Object.entries(entrypoints)) {
      const functions = Object.entries(entrypoint).flatMap(([name, value]) =>
        typeof value === 'function' && !Function.prototype.toString.call(value).startsWith('class') ? [name] : []
      );
      expect(functions, path).toEqual([]);
    }
  });

  it('should keep the root entrypoint focused on shared data APIs', () => {
    for (const name of expectedLayoutRuntimeExports) {
      expect(scenePackage).toHaveProperty(name);
    }
    for (const name of internalLayoutRuntimeExports) {
      expect(scenePackage).not.toHaveProperty(name);
    }
    expect(scenePackage).not.toHaveProperty('TRI_VERTEX');
    for (const name of internalMathRuntimeExports) {
      expect(scenePackage).not.toHaveProperty(name);
    }
    for (const name of internalRecordSourceRuntimeExports) {
      expect(scenePackage).not.toHaveProperty(name);
    }
    for (const name of componentEntrypointRuntimeExports) {
      expect(scenePackage).not.toHaveProperty(name);
    }

    expectTypeOf<HasPublicScene>().toEqualTypeOf<false>();
    expectTypeOf<HasPublicCreatePointSource>().toEqualTypeOf<false>();
    expectTypeOf<HasPublicDefineLayout>().toEqualTypeOf<false>();
    expectTypeOf<MarkerBufferHasCommit>().toEqualTypeOf<false>();
    expectTypeOf<PointSourceIsMarkerSource>().toEqualTypeOf<false>();
    expectTypeOf<RawMarkerSourceIsAccepted>().toEqualTypeOf<false>();
    expectTypeOf<SceneCameraHasFovy>().toEqualTypeOf<false>();
    expectTypeOf<SceneCameraHasHeight>().toEqualTypeOf<false>();
    expectTypeOf<SceneCameraHasMode>().toEqualTypeOf<false>();
    expectTypeOf<SceneCameraHasPhi>().toEqualTypeOf<false>();
    expectTypeOf<SceneCameraHasTheta>().toEqualTypeOf<false>();
    expectTypeOf<SceneCubesHasCommit>().toEqualTypeOf<false>();
    expectTypeOf<SceneFrameHasSetTransform>().toEqualTypeOf<false>();
    expectTypeOf<SceneFrameHasTransform>().toEqualTypeOf<false>();
    expectTypeOf<SceneHitHasInstanceIndex>().toEqualTypeOf<false>();
    expectTypeOf<SceneLabelsHasStale>().toEqualTypeOf<false>();
    expectTypeOf<SceneLabels['source']>().toEqualTypeOf<LabelSource | null>();
    expectTypeOf<SceneArrows['source']>().toEqualTypeOf<ArrowSource | null>();
    expectTypeOf<SceneCubes['source']>().toEqualTypeOf<CubeSource | null>();
    expectTypeOf<SceneLinesHasInstances>().toEqualTypeOf<false>();
    expectTypeOf<SceneLinesHasVertices>().toEqualTypeOf<false>();
    expectTypeOf<LayerWithFeatureIds<PublicFeatureIdLayer>>().toEqualTypeOf<never>();
    expectTypeOf<SceneMeshGeometryArrayKey>().toEqualTypeOf<never>();
    expectTypeOf<SceneBodyHasSetGeometry>().toEqualTypeOf<false>();
    expectTypeOf<SceneHeightfieldHasSetGrid>().toEqualTypeOf<false>();
    expectTypeOf<SceneMeshHasSetGeometry>().toEqualTypeOf<false>();
    expectTypeOf<SceneMeshHasTexture>().toEqualTypeOf<false>();
    expectTypeOf<MarkerBufferHasBytes>().toEqualTypeOf<false>();
    expectTypeOf<FieldType>().toEqualTypeOf<'f32' | 'f32x2' | 'f32x3' | 'f32x4' | 'u32' | 'unorm8x4'>();
    expectTypeOf<FieldSpec['type']>().toEqualTypeOf<FieldType>();
    expectTypeOf<LayoutDescriptor['fields']>().toEqualTypeOf<Readonly<Record<string, Readonly<FieldSpec>>>>();
    expectTypeOf<SceneLines['source']>().toEqualTypeOf<LineVertexSource | null>();
    expectTypeOf<LineVertexBuffer['featureIds']>().toEqualTypeOf<SceneFeatureIds | null>();
    expectTypeOf<MarkerBuffer['featureIds']>().toEqualTypeOf<SceneFeatureIds | null>();
    expectTypeOf<LabelBuffer['featureIds']>().toEqualTypeOf<SceneFeatureIds | null>();
    expectTypeOf<PointBuffer['featureIds']>().toEqualTypeOf<SceneFeatureIds | null>();
    expectTypeOf<TriangleVertexBuffer['featureIds']>().toEqualTypeOf<SceneFeatureIds | null>();
    expectTypeOf<SceneHeightfield['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<SceneMesh['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Extract<keyof SceneBody, 'asset' | 'format' | 'src'>>().toEqualTypeOf<never>();
    expectTypeOf<SceneBody['loadComplete']>().toEqualTypeOf<Promise<void>>();
    expectTypeOf<Extract<keyof SceneMesh, 'format'>>().toEqualTypeOf<never>();
    expectTypeOf<SceneMesh['src']>().toEqualTypeOf<string>();
    expectTypeOf<SceneMesh['loadComplete']>().toEqualTypeOf<Promise<void>>();
    expectTypeOf<SceneMesh['position']>().toEqualTypeOf<Vec3>();
    expectTypeOf<SceneMesh['orientation']>().toEqualTypeOf<Quaternion | null>();
    expectTypeOf<SceneShape['orientation']>().toEqualTypeOf<Quaternion | null>();
    expectTypeOf<
      Extract<keyof SceneFrame | keyof SceneJoint | keyof SceneShape | keyof SceneMesh, 'rpy'>
    >().toEqualTypeOf<never>();
    expectTypeOf<SceneMesh['scale']>().toEqualTypeOf<Vec3>();
    expectTypeOf<SceneBody['source']>().toEqualTypeOf<BodyInstanceSource | null>();
    expectTypeOf<SceneBody['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ScenePolygon['source']>().toEqualTypeOf<PolygonInstanceSource | null>();
    expectTypeOf<ScenePolygon['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<MarkerInit['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<PointInit['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<LabelInit['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Label['color']>().toEqualTypeOf<RGBA | 'currentColor'>();
    expectTypeOf<Marker['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Point['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Label['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ScenePoints['source']>().toEqualTypeOf<PointSource | null>();
    expectTypeOf<SceneTriangles['source']>().toEqualTypeOf<TriangleVertexSource | null>();
    expectTypeOf<ScenePolygon['geometry']>().toEqualTypeOf<PolygonGeometry | null>();
    expectTypeOf<PolygonPoint>().toEqualTypeOf<readonly [number, number]>();
    expectTypeOf<PolygonRing>().toEqualTypeOf<readonly PolygonPoint[]>();
    expectTypeOf<Mat4>().toEqualTypeOf<Float32Array>();
    expectTypeOf<Vec3>().toEqualTypeOf<[number, number, number]>();
    expectTypeOf<Quaternion>().toEqualTypeOf<[number, number, number, number]>();
    expectTypeOf<RGBA>().toEqualTypeOf<[number, number, number, number]>();
    expectTypeOf<SceneCameraState['pose']>().toEqualTypeOf<ScenePose>();
    expectTypeOf<SceneCameraState['pose']['position']>().toEqualTypeOf<Readonly<Vec3>>();
    expectTypeOf<SceneCameraState['pose']['orientation']>().toEqualTypeOf<Readonly<Quaternion>>();
    expectTypeOf<SceneCameraState['projection']['near']>().toEqualTypeOf<number>();
    expectTypeOf<SceneCameraState['projection']['far']>().toEqualTypeOf<number>();
    expectTypeOf<ScenePose['position']>().toEqualTypeOf<Readonly<Vec3>>();
    expectTypeOf<ScenePose['orientation']>().toEqualTypeOf<Readonly<Quaternion>>();
    expectTypeOf<ScenePublishOptions['activeCount']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<SceneMeshGeometry['positions']>().toEqualTypeOf<Float32Array>();
    expectTypeOf<SceneTextureCaptureResult['status']>().toEqualTypeOf<'applied' | 'failed' | 'superseded'>();
    expectTypeOf<SceneClientPoint['visibility']>().toEqualTypeOf<'clipped' | 'visible'>();
    expectTypeOf<SceneClientPointOptions['frame']>().toEqualTypeOf<SceneFrame | SceneBody | SceneJoint | SceneModel>();
    expectTypeOf<SceneRay['origin']>().toEqualTypeOf<Readonly<Vec3>>();
    expectTypeOf<ScenePickHit['target']>().toEqualTypeOf<ScenePickTarget>();
    expectTypeOf<ScenePickHit['clientX']>().toEqualTypeOf<number>();
    expectTypeOf<ScenePickHit['clientY']>().toEqualTypeOf<number>();
    expectTypeOf<ScenePickHit['featureId']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<SceneFeatureIdMap['values']>().toEqualTypeOf<Uint32Array>();
    expectTypeOf<SceneFeatureIdMap['validity']>().toEqualTypeOf<Uint8Array | undefined>();
    expectTypeOf<InstanceTarget['index']>().toEqualTypeOf<number>();
    expectTypeOf<LabelTarget['index']>().toEqualTypeOf<number>();
    expectTypeOf<PointTarget['index']>().toEqualTypeOf<number>();
    expectTypeOf<SegmentTarget['index']>().toEqualTypeOf<number>();
    expectTypeOf<TriangleTarget['index']>().toEqualTypeOf<number>();
    expectTypeOf<SurfaceTargetHasIndex>().toEqualTypeOf<false>();
    expectTypeOf<SceneClick['source']>().toEqualTypeOf<HTMLElement>();
    expectTypeOf<HTMLElementEventMap['nve-scene-click']['detail']>().toEqualTypeOf<SceneClick>();
    expectTypeOf<ScenePointerEnter>().toMatchTypeOf<ScenePickHit>();
    expectTypeOf<ScenePointerLeave>().toMatchTypeOf<ScenePickHit>();
    expectTypeOf<HTMLElementEventMap['nve-scene-pointerenter']['detail']>().toEqualTypeOf<ScenePointerEnter>();
    expectTypeOf<HTMLElementEventMap['nve-scene-pointerleave']['detail']>().toEqualTypeOf<ScenePointerLeave>();
    expectTypeOf<SceneEventMap['nve-scene-camera-change']['detail']>().toEqualTypeOf<SceneCameraChangeDetail>();
    expectTypeOf<SceneEventMap['nve-scene-error']['detail']>().toEqualTypeOf<SceneErrorDetail>();
    expectTypeOf<Scene['renderComplete']>().toEqualTypeOf<Promise<void>>();
    expectTypeOf<SceneEventMap['nve-scene-pointerenter']['detail']>().toEqualTypeOf<ScenePointerEnter>();
    expectTypeOf<SceneEventMap['nve-scene-pointerleave']['detail']>().toEqualTypeOf<ScenePointerLeave>();
    expectTypeOf<SceneEventMap['nve-scene-ready']>().toEqualTypeOf<CustomEvent<void>>();
  });

  it('should register the current inventory from the all-elements bundle', async () => {
    const bundle = await import('./bundle.js');

    for (const element of [
      Scene,
      SceneArrows,
      SceneAxes,
      SceneCamera,
      SceneCones,
      SceneCubes,
      SceneCylinders,
      SceneFrame,
      SceneGridlines,
      SceneHeightfield,
      SceneModel,
      SceneJoint,
      SceneLabels,
      SceneMesh,
      SceneBody,
      SceneShape,
      ScenePolygon,
      ScenePyramids,
      SceneSpheres,
      SceneLines,
      ScenePoints,
      SceneTriangles
    ]) {
      expect(Reflect.get(bundle, element.name)).toBe(element);
      expect(customElements.get(element.metadata.tag)).toBe(element);
    }
    for (const buffer of [ArrowBuffer, ConeBuffer, CubeBuffer, CylinderBuffer, PyramidBuffer, SphereBuffer]) {
      expect(scenePackage).not.toHaveProperty(buffer.name);
    }
  });

  it('types batch publication for marker layers only', () => {
    type Batch = { readonly ranges: readonly { start: number; count: number }[]; readonly activeCount: number };
    expectTypeOf<Parameters<SceneCubes['publish']>[0]>().toEqualTypeOf<SceneMarkerPublishOptions | undefined>();
    expectTypeOf<Parameters<SceneArrows['publish']>[0]>().toEqualTypeOf<SceneMarkerPublishOptions | undefined>();
    expectTypeOf<ScenePublishOptions>().toExtend<SceneMarkerPublishOptions>();
    expectTypeOf<Batch>().toExtend<SceneMarkerPublishOptions>();
    expectTypeOf<Batch & { start: number }>().not.toExtend<SceneMarkerPublishOptions>();
    expectTypeOf<Batch & { count: number }>().not.toExtend<SceneMarkerPublishOptions>();
    expectTypeOf<{ ranges: readonly { start: number }[] }>().not.toExtend<SceneMarkerPublishOptions>();
    expectTypeOf<Batch>().not.toExtend<Parameters<ScenePoints['publish']>[0]>();
    expectTypeOf<Batch>().not.toExtend<Parameters<SceneLines['publish']>[0]>();
    expectTypeOf<Batch>().not.toExtend<Parameters<SceneTriangles['publish']>[0]>();
    expectTypeOf<Batch>().not.toExtend<Parameters<SceneLabels['publish']>[0]>();
  });
});
