---
{
  title: 'Scene Camera',
  description: 'Camera poses, orbit, follow, and top behaviors, plus bounds queries and explicit fitting for Scene.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-camera'
}
---

## Installation

{% install 'nve-scene-camera' %}

See [Scene Frame](/docs/scene/frame/) for world coordinates and [Scene Interaction](/docs/scene/interaction/#convert-coordinates) for projection queries.

## Behavior-specific properties

{% api 'nve-scene-camera' 'property' 'behavior' %}

| Behavior | Active inputs                                                            |
| -------- | ------------------------------------------------------------------------ |
| Pose     | Position, orientation, optional frame, projection, clipping              |
| Orbit    | Target, heading, distance, angles, distance limits, projection, clipping |
| Follow   | Frame and follow mode                                                    |
| Top      | Target, heading, altitude, orthographic extent, clipping                 |

Positions, targets, distances, and clipping use meters. Heading, polar angle, azimuth, and vertical field of view use radians. A resolved camera snapshot contains the world-space optical pose and the clipping settings for its projection.

Pose preserves the authored rotation and roll. Orbit supports pointer, touch, wheel, and keyboard navigation. When you combine orbit and follow, follow sets the moving target and orbit controls distance, angles, and projection.

## Behavior Orbit

{% example 'nve-scene-camera' 'BehaviorOrbit' %}

## Behavior Follow

{% api 'nve-scene-camera' 'property' 'frame' %}

{% api 'nve-scene-camera' 'property' 'followMode' %}

{% example 'nve-scene-camera' 'BehaviorFollow' %}

## Behavior Top

{% api 'nve-scene-camera' 'property' 'altitude' %}

{% api 'nve-scene-camera' 'property' 'frustumHeight' %}

{% example 'nve-scene-camera' 'BehaviorTop' %}

## Preview a camera view

Use `createLookAtPose(eye, target, up)` to build an optical pose from three world-space vectors. The camera looks toward the target along its local +Z axis. The component of `up` perpendicular to the view direction sets the top of the viewport, so you can control roll. Use `[0, 0, 1]` for a level view in a Z-up scene. For a view directly along Z, choose a horizontal up direction. Coincident eye and target, zero up, and an up direction too close to the view axis throw `RangeError`.

Use `createViewportProjection()` to capture an explicit camera state and viewport size. Reuse the returned projection for points that share the same view. This also works before a scene has submitted a frame, or with a camera state for a future view.

```typescript
import { createLookAtPose, createViewportProjection } from '@nvidia-elements/scene';

const pose = createLookAtPose([8, -10, 4], [0, 0, 1], [0, 0, 1]);
const view = createViewportProjection(
  { pose, projection: { mode: 'perspective', verticalFieldOfView: Math.PI / 4, near: 0.5, far: 100 } },
  { width: 800, height: 450 }
);
const projected = view.projectWorldPoint([0, 0, 1]);
const world = projected && view.unprojectViewportPoint(projected);
```

Both perspective and orthographic cameras use top-left viewport coordinates, with positive X to the right and positive Y down. Use the same units for the viewport dimensions and coordinates. Depth follows WebGPU and ranges from zero on the near plane to one on the far plane. Projected coordinates outside the clip volume have `visibility: 'clipped'` and retain their position and depth. Visibility describes clipping only. You can unproject offscreen coordinates with an explicit depth.

Invalid camera state or viewport dimensions throw. Both conversions return `null` for invalid points or when they can't produce a finite result. Perspective projection also returns `null` for points on or behind the plane through the eye.

## Bounds and camera fitting

Query bounds and fit explicitly to frame selected content. Later content publications preserve the current view.

```typescript
// Capture initial content, then wait for declarative frame inputs and layout.
await Promise.all([scene.updateComplete, vehicleFrame.updateComplete]);
const bounds = scene.getBounds({ content: [vehicleFrame] });
scene.fitCamera(camera, bounds, { padding: 0.1 });
```

### Query snapshot

{% api 'nve-scene' 'method' 'getBounds' %}

Select layers, frames, ancestor containers, or the scene with `content`. Use `exclude` to omit reference geometry or entire subtrees. Overlapping roots contribute each layer once, and the query ignores nested scenes.

The query reads the latest captured assignment or successful publication. It supports detached content owned by the scene and does not wait for `ready`, drain uploads, or publish pending edits. Frame and joint transforms reflect current CPU state. Composition and accumulation retain JavaScript number precision at large origins.

| Content or state                                              | Contribution                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Primitive instances                                           | Conservative boxes transformed by instance and frame poses. Arrows extend from origin toward the head. |
| Meshes, bodies, polygons                                      | Captured geometry boxes transformed by instances. Geometry without a source uses identity placement.   |
| Terrain                                                       | Captured grid positions and heights.                                                                   |
| Triangles                                                     | Published active vertex prefix.                                                                        |
| World-sized points                                            | Positions expanded to contain the camera-facing square at any orientation.                             |
| World-width lines                                             | Positions expanded for width and bounded joins. Incomplete topology contributes nothing.               |
| Pixel-sized points and lines                                  | Positions only.                                                                                        |
| Labels                                                        | Only anchors contribute. Text metrics and camera pose have no effect.                                  |
| `countLimit`                                                  | Restricts the active prefix as it does for rendering.                                                  |
| Hidden layer or DOM ancestor                                  | Contributes only with `includeHidden: true`. CSS visibility does not affect selection.                 |
| Empty or invalid sources, invalid frames, or pending elements | No contribution. Other valid content still contributes.                                                |
| Unloaded mesh parts                                           | No contribution. Await `body.loadComplete` for body mesh files.                                        |

Opacity, occlusion, culling, and unused capacity have no effect on bounds. Bounds for curved primitives, transformed mesh boxes, and line joins can be conservative. Increase fit padding if pixel footprints or label text extend beyond the view.

```typescript
const bounds = scene.getBounds({ content: [scene], exclude: [grid, axes] });
scene.fitCamera(camera, bounds);
```

### Explicit fitting

{% api 'nve-scene' 'method' 'fitCamera' %}

Fitting preserves perspective field of view and roll. Standalone orbit and top cameras target the box center. A pose camera moves while preserving its optical rotation. A framed pose also keeps its frame and local orientation. Orbit combined with follow keeps the tracked target and heading and adjusts distance or extent around that target.

Perspective fitting accounts for every corner and depth. Orthographic fitting changes `frustumHeight` independently of distance or altitude. Both derive positive near and far clipping distances with numerical slack. Orbit preserves `minDistance` and expands `maxDistance` as needed. Widen clipping afterward if the scene contains other moving content.

Padding defaults to 0.1 of each viewport dimension at each edge and must be in `[0, 0.5)`. Aspect defaults to scene width divided by height and must be positive and finite. Supply an aspect to fit before layout or wait for nonzero viewport dimensions. A resize leaves the current fit in place. Planar and linear bounds fit directly. For a single point, the fit uses a virtual one-meter box and preserves the original bounds.

Fitting schedules rendering without waiting for submission or emitting a navigation event. Disabled, conflicted, unresolved, invalid, or follow-only cameras throw `InvalidStateError`. A foreign camera throws `TypeError`. Invalid options, malformed or reversed bounds, and non-finite arithmetic leave inputs unchanged.
