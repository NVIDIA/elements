// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  createLookAtPose,
  createViewportProjection,
  type SceneCameraProjection,
  type SceneCameraState,
  type ScenePose,
  type SceneProjectedPoint,
  type SceneViewport,
  type SceneViewportPoint,
  type SceneViewportProjection,
  type Vec3
} from '@nvidia-elements/scene';

import { rotateVectorByQuaternion } from '../../math/quaternion.js';

const viewport = { width: 800, height: 400 };
const opticalPose: ScenePose = { position: [0, 0, 0], orientation: [0, 0, 0, 1] };
const perspective: SceneCameraProjection = { mode: 'perspective', verticalFieldOfView: Math.PI / 2, near: 2, far: 10 };
const orthographic: SceneCameraProjection = { mode: 'orthographic', frustumHeight: 4, near: 2, far: 10 };

function expectVector(actual: Readonly<Vec3> | null, expected: Readonly<Vec3>) {
  for (const [axis, value] of expected.entries()) expect(actual?.[axis]).toBeCloseTo(value, 10);
}

function viewportPoint(viewportX: number, viewportY: number, depth: number): SceneViewportPoint {
  // eslint-disable-next-line id-length -- Viewport coordinates use the public x and y property names.
  return { x: viewportX, y: viewportY, depth };
}

describe('createLookAtPose', () => {
  it('aligns the optical axes with the view direction and supplied up', () => {
    const eye: Vec3 = [2, -4, 3];
    const pose = createLookAtPose(eye, [2, 1, 3], [0, 0, 2]);
    eye[0] = 8;

    expect(pose.position).toEqual([2, -4, 3]);
    expect(Math.hypot(...pose.orientation)).toBeCloseTo(1, 12);
    expectVector(rotateVectorByQuaternion([1, 0, 0], pose.orientation), [1, 0, 0]);
    expectVector(rotateVectorByQuaternion([0, 1, 0], pose.orientation), [0, 0, -1]);
    expectVector(rotateVectorByQuaternion([0, 0, 1], pose.orientation), [0, 1, 0]);
  });

  it('rolls with the perpendicular component of up', () => {
    const pose = createLookAtPose([0, 0, 0], [0, 1, 0], [2, 3, 0]);
    expectVector(rotateVectorByQuaternion([0, 1, 0], pose.orientation), [-1, 0, 0]);
    expectVector(rotateVectorByQuaternion([0, 0, 1], pose.orientation), [0, 1, 0]);
  });

  it('normalizes small and large finite directions before finding the camera axes', () => {
    const reference = createLookAtPose([0, 0, 0], [0, 0, 1], [1, 1, 0]);
    const expected = rotateVectorByQuaternion([0, 1, 0], reference.orientation);
    for (const scale of [Number.MIN_VALUE, Number.MAX_VALUE]) {
      const pose = createLookAtPose([0, 0, 0], [0, 0, scale], [scale, scale, 0]);
      expectVector(rotateVectorByQuaternion([0, 1, 0], pose.orientation), expected);
    }
  });

  const invalidDirections = [
    { name: 'coincident positions', eye: [1, 2, 3], target: [1, 2, 3], up: [0, 0, 1] },
    { name: 'zero up', eye: [0, 0, 0], target: [1, 2, 3], up: [0, 0, 0] },
    { name: 'parallel up', eye: [0, 0, 0], target: [1, 2, 3], up: [2, 4, 6] },
    { name: 'opposite up', eye: [0, 0, 0], target: [1, 2, 3], up: [-2, -4, -6] },
    { name: 'nearly parallel up', eye: [0, 0, 0], target: [1, 0, 0], up: [1, Number.EPSILON / 2, 0] },
    { name: 'nonfinite target', eye: [0, 0, 0], target: [1, NaN, 3], up: [0, 0, 1] },
    { name: 'nonfinite eye', eye: [0, 0, Infinity], target: [1, 2, 3], up: [0, 0, 1] },
    { name: 'nonfinite up', eye: [0, 0, 0], target: [1, 2, 3], up: [NaN, 0, 1] }
  ] satisfies { name: string; eye: Vec3; target: Vec3; up: Vec3 }[];

  for (const { name, eye, target, up } of invalidDirections) {
    it(`rejects ${name}`, () => {
      expect(() => createLookAtPose(eye, target, up)).toThrow(RangeError);
    });
  }
});

describe('createViewportProjection', () => {
  it('exports the camera and viewport contracts from the package root', () => {
    expectTypeOf(createLookAtPose).returns.toEqualTypeOf<ScenePose>();
    expectTypeOf(createViewportProjection).parameters.toEqualTypeOf<[SceneCameraState, SceneViewport]>();
    expectTypeOf(createViewportProjection).returns.toEqualTypeOf<SceneViewportProjection>();
    expectTypeOf<SceneViewportProjection['projectWorldPoint']>().returns.toEqualTypeOf<SceneProjectedPoint | null>();
    expectTypeOf<SceneViewportProjection['unprojectViewportPoint']>().parameter(0).toEqualTypeOf<SceneViewportPoint>();
    expectTypeOf<SceneViewportProjection['unprojectViewportPoint']>().returns.toEqualTypeOf<Vec3 | null>();
    expectTypeOf<SceneProjectedPoint>().toExtend<SceneViewportPoint>();
  });

  for (const projection of [perspective, orthographic]) {
    it(`maps ${projection.mode} coordinates and normalized clipping depth`, () => {
      const view = createViewportProjection({ pose: opticalPose, projection }, viewport);

      const near = view.projectWorldPoint([1, 0.5, 2]);
      expect(near?.x).toBeCloseTo(500);
      expect(near?.y).toBeCloseTo(250);
      expect(near).toMatchObject({ depth: 0, visibility: 'visible' });
      expect(view.projectWorldPoint([0, 0, 10])).toEqual({ ...viewportPoint(400, 200, 1), visibility: 'visible' });
      expectVector(view.unprojectViewportPoint(viewportPoint(500, 250, 0)), [1, 0.5, 2]);
      expectVector(view.unprojectViewportPoint(viewportPoint(400, 200, 1)), [0, 0, 10]);
    });

    it(`retains clipped ${projection.mode} coordinates in each dimension`, () => {
      const view = createViewportProjection({ pose: opticalPose, projection }, viewport);

      const offscreen = view.projectWorldPoint([5, -3, 2]);
      expect(offscreen?.x).toBeCloseTo(900);
      expect(offscreen?.y).toBeCloseTo(-100);
      expect(offscreen).toMatchObject({ depth: 0, visibility: 'clipped' });
      expect(view.projectWorldPoint([0, 0, 1])?.visibility).toBe('clipped');
      expect(view.projectWorldPoint([0, 0, 11])?.visibility).toBe('clipped');

      const points: Vec3[] = [
        [5, -3, 2],
        [0, 0, 1],
        [0, 0, 11]
      ];
      for (const point of points) {
        const projected = view.projectWorldPoint(point);
        if (!projected) throw new Error('Expected a clipped point.');
        expectVector(view.unprojectViewportPoint(projected), point);
      }
    });

    it(`round trips rolled, translated ${projection.mode} views`, () => {
      const pose = createLookAtPose([2, -4, 3], [2, 1, 3], [1, 0, 0]);
      const view = createViewportProjection({ pose, projection }, viewport);
      const target = view.projectWorldPoint([2, 1, 3]);
      const point = view.projectWorldPoint([3, 1, 3]);
      if (!target || !point) throw new Error('Expected both world points to project.');

      expect(target.x).toBeCloseTo(400);
      expect(target.y).toBeCloseTo(200);
      expect(point.x).toBeCloseTo(target.x);
      expect(point.y).toBeLessThan(target.y);
      expectVector(view.unprojectViewportPoint(point), [3, 1, 3]);
    });
  }

  it('captures camera state and viewport size for repeated projections', () => {
    const pose = { position: [0, 0, 0] as Vec3, orientation: [0, 0, 0, 1] as const };
    const projection = { ...orthographic };
    const size = { ...viewport };
    const view = createViewportProjection({ pose, projection }, size);
    pose.position[0] = 1;
    projection.far = 20;
    size.width = 1600;

    expect(view.projectWorldPoint([0, 0, 10])).toEqual({ ...viewportPoint(400, 200, 1), visibility: 'visible' });
    expectVector(view.unprojectViewportPoint(viewportPoint(400, 200, 1)), [0, 0, 10]);
  });

  it('distinguishes points behind perspective and orthographic cameras', () => {
    const perspectiveView = createViewportProjection({ pose: opticalPose, projection: perspective }, viewport);
    const orthographicView = createViewportProjection({ pose: opticalPose, projection: orthographic }, viewport);
    expect(perspectiveView.projectWorldPoint([1, 2, 0])).toBeNull();
    expect(perspectiveView.projectWorldPoint([1, 2, -1])).toBeNull();
    expect(orthographicView.projectWorldPoint([0, 0, -2])).toEqual({
      ...viewportPoint(400, 200, -0.5),
      visibility: 'clipped'
    });
  });

  it('rejects malformed camera states and unusable viewports before conversion', () => {
    const state = { pose: opticalPose, projection: perspective };
    const invalid = { ...state, projection: { ...perspective, near: 10 } };
    expect(() => createViewportProjection(invalid, viewport)).toThrow(RangeError);
    expect(() => createViewportProjection(state, { width: 0, height: 400 })).toThrow(RangeError);
    expect(() => createViewportProjection(state, { width: 800, height: Infinity })).toThrow(RangeError);
    expect(() => createViewportProjection(state, null as never)).toThrow(TypeError);
  });

  it('returns null for invalid points, nonfinite results, and a perspective point at infinity', () => {
    const state = { pose: opticalPose, projection: perspective };
    const view = createViewportProjection(state, viewport);

    expect(view.projectWorldPoint([Infinity, 0, 2])).toBeNull();
    expect(view.projectWorldPoint([Number.MAX_VALUE, 0, 0.125])).toBeNull();
    expect(view.unprojectViewportPoint(viewportPoint(400, 200, NaN))).toBeNull();
    expect(view.unprojectViewportPoint(viewportPoint(400, 200, 1.25))).toBeNull();
    expect(view.unprojectViewportPoint(null as never)).toBeNull();
  });
});
