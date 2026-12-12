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
