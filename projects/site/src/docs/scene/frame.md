---
{
  title: 'Scene Frame',
  description: 'Named, nested coordinate frames for Scene data.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-frame'
}
---

## Installation

{% install 'nve-scene-frame' %}

## Coordinate and unit conventions

Scene uses a right-handed world aligned with REP-103. Positive X points forward, positive Y points left, and positive Z points up. Positive rotations are counterclockwise when you look from the positive axis toward the origin.

{% api 'nve-scene-frame' 'property' 'position' %}

{% api 'nve-scene-frame' 'property' 'orientation' %}

Convert URDF roll, pitch, and yaw radians to an orientation quaternion with `quaternionFromRpy`.

```js
import { quaternionFromRpy } from '@nvidia-elements/scene';

frame.orientation = quaternionFromRpy([0, 0, Math.PI / 2]);
```

See [camera behavior](/docs/scene/camera/), [mesh geometry](/docs/scene/mesh/), and [packed record layouts](/docs/scene/record-buffers/#direct-byte-writes) for their specialized inputs.

## Named parent references

Nested and named frames both compose by multiplying the parent transform by the local transform. Named parents can appear in any document order. Layers and cameras use the same named-frame lookup, and each nested scene has its own registry.

{% api 'nve-scene-frame' 'property' 'frame' %}

```html
<nve-scene-frame name="base" position="[1,0,0]"></nve-scene-frame>
<nve-scene-frame name="tool" frame="base" position="[0,0,1]"></nve-scene-frame>
<nve-scene-body frame="tool">
  <nve-scene-shape type="cube"></nve-scene-shape>
</nve-scene-body>
```

## Opacity

{% api 'nve-scene-frame' 'property' 'opacity' %}

Use `opacity` to fade one layer or a group of layers. A layer inherits opacity from the same parents that supply its transform. An explicit `frame` reference selects that parent even when the layer sits inside another frame. Nested scenes have independent frame trees.

```html
<nve-scene-frame name="history" opacity="0.5">
  <nve-scene-cubes opacity="0.5" source='[{"color":"rgba(118,185,0,0.8)"}]'></nve-scene-cubes>
</nve-scene-frame>
<nve-scene-gridlines frame="history"></nve-scene-gridlines>
```

The cube has an effective alpha of about 0.2 (0.8 × 0.5 × 0.5). The grid retains half its original alpha. Source colors, material alpha, and tint stay intact. Assign a new value directly without calling `publish()`.

```js
const historyFrame = scene.querySelector('nve-scene-frame[name="history"]');
historyFrame.opacity = 0;
await scene.renderComplete;
```

At zero, the layers stop drawing and receiving picks. Their transforms, bounds, and prepared geometry remain available. Restore the frame to 1 to reveal the layers with their own opacity values.

Scene applies opacity to each fragment before blending. Overlapping surfaces can show through each other, including the far side of a closed shape. A frame does not flatten its children into a single image. For a compound body, fade the body or its parent frame to reuse geometry. Changing a mesh part directly rebuilds the body.

## Current poses

{% api 'nve-scene-frame' 'property' 'pose' %}

{% api 'nve-scene-frame' 'method' 'getWorldMatrix' %}

Frame and camera composition uses double precision on the CPU. Keep packed Float32 positions near their frame origin and put large translations on frames to preserve small offsets. Public matrices use column-major Float32 values.

When telemetry and an editor can both move a frame, the application chooses which updates to apply. Assign both fields from an accepted telemetry sample before querying the resulting transform.

```js
const sample = { position: [2, 3, 0], orientation: [0, 0, 1, 0] };
robotFrame.position = sample.position;
robotFrame.orientation = sample.orientation;

// An editor then moves the robot, preserving the orientation from telemetry.
robotFrame.position = [5, 3, 0];
const currentPose = robotFrame.pose; // { position: [5, 3, 0], orientation: [0, 0, 1, 0] }
```

## Convert points

{% api 'nve-scene-frame' 'method' 'getWorldPoint' %}

{% api 'nve-scene-frame' 'method' 'getLocalPoint' %}

```js
const sensorPoint = [1, 0, 0];
const worldPoint = sensorFrame.getWorldPoint(sensorPoint);
const roundTrip = worldPoint ? sensorFrame.getLocalPoint(worldPoint) : null;
```

## Frame names

{% api 'nve-scene-frame' 'property' 'name' %}

See [models](/docs/scene/model/) for name scopes and [joints](/docs/scene/joint/) for articulated motion.
