# @nvidia-elements/scene

WebGPU-backed 3D Web Components for NVIDIA Elements. Scene is a curated, high-performance visualization foundation for operator-facing robotics and spatial-monitoring applications.

Scene uses declarative Web Components for stable scene structure and packed data paths for frequently updated geometry. Use it to display the current state of robots, facilities, telemetry, perception output, and spatial annotations.

The application owns transport, timing, buffering, interpolation, replay, and the selection of one coherent current snapshot. Scene owns snapshot validation, scene-local frame composition, GPU resources, rendering, vector labels, picking, and device recovery. Scene does not store transform history or synchronize independent assignments. Prepare an atomic update before assigning its transforms, sensor buffers, and annotations. See the [Scene documentation](https://nvidia.github.io/elements/docs/scene/) for public usage and the [architecture guide](ARCHITECTURE.md) for contributor responsibilities and feature boundaries.

## Install and register

```sh
pnpm add @nvidia-elements/scene
```

Import the root entrypoint for shared types, camera utilities, canonical packed wire-format descriptors, and buffer classes. Import element classes from their standalone entrypoints.

```ts
import { MarkerBuffer } from '@nvidia-elements/scene';
import type { Scene } from '@nvidia-elements/scene/scene';
```

Import one `define.js` entrypoint when an app uses a specific element. It registers that element and its required Scene dependencies.

```ts
import '@nvidia-elements/scene/axes/define.js';
import '@nvidia-elements/scene/cubes/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
import '@nvidia-elements/scene/labels/define.js';
```

Use `createLookAtPose(eye, target, up)` and `createViewportProjection(cameraState, viewport)` from the root entrypoint to [preview a view](../site/src/docs/scene/camera.md#preview-a-camera-view) without moving a live camera.

## First scene

Use `shading="lit"` for depth cues and `shading="unlit"` for colors that encode data. Polygons default to unlit. Other surfaces with normals default to lit. Set shading on the body to control all its parts.

A body is one rigid compound of shapes and meshes. Assign `geometry` or author shape and mesh children; use a mesh
child's `src` when geometry comes from a file. The URL extension selects a lazily loaded decoder; Scene ships STL support.

```html
<nve-scene aria-label="Robot base" style="height: 480px">
  <nve-scene-camera behavior="orbit" target="[0,0,0.3]" distance="3"></nve-scene-camera>
  <nve-scene-gridlines></nve-scene-gridlines>
  <nve-scene-body tint="#76b900">
    <nve-scene-shape type="cylinder" position="[0,0,0.15]" scale="[0.58,0.58,0.3]"></nve-scene-shape>
  </nve-scene-body>
</nve-scene>
```

```ts
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/camera/define.js';
import '@nvidia-elements/scene/gridlines/define.js';
```

Load a rigid visual from a file with a mesh part:

```html
<nve-scene-body>
  <nve-scene-mesh src="/bodies/robot-base.stl" color="#76b900"></nve-scene-mesh>
  <nve-scene-mesh src="/bodies/robot-motor.stl" position="[0,0,0.1]" color="#222326"></nve-scene-mesh>
</nve-scene-body>
```

```ts
import '@nvidia-elements/scene/mesh/define.js';
```

The fragment supports future sub-asset selection and passes unchanged to the decoder. STL ignores it.
Await `body.loadComplete` for decoded and captured geometry from every mesh part and pending body compilation.
Assign body and mesh data through `geometry`, and terrain data through `grid`. Keep the assigned inputs
unchanged until the element's `loadComplete` promise settles. Large captures run in bounded tasks and retain
accepted data until success; a newer assignment or disconnect cancels pending capture. Once capture completes,
Scene owns its snapshot. Publish later edits with `mesh.publishGeometry()` or `terrain.publish()`, or assign a replacement.
Mesh snapshots and prepared geometry each have a 256 MiB allocation limit; heightfield layers limit prepared
geometry to 256 MiB and validate dimensions before copying samples.

## Smooth geometry edges

Set `antialias="msaa"` on `<nve-scene>` to enable four samples per pixel for opaque and translucent geometry.
The default, `none`, uses one sample per pixel. The four-sample mode uses more GPU memory. Picking always tests the pixel center.
Change `scene.antialias` at runtime and await `scene.renderComplete` before capturing a frame.

## Update an elevation grid

After the initial capture, edit the producer arrays and call `terrain.publish()` to copy all samples. To copy a rectangle, pass its first column, first row, width, and height in samples. Queries reflect the edit immediately.

```ts
terrain.grid = { columns, rows, spacing, heights };
await terrain.loadComplete;
heights[row * columns + column] = elevation;
terrain.publish({ column, row, width: 1, height: 1 });
await scene.renderComplete;
```

## Fade a layer or frame

Set `opacity` on a layer or any of its resolved parent frames. Each value multiplies the original alpha. Set it back to 1 to restore the original colors. An opacity of 0 removes the layer from drawing and picking while keeping its geometry available.

```ts
const frame = document.querySelector('nve-scene-frame')!;
frame.opacity = 0.5;
await scene.renderComplete;
```

An opacity change needs no `publish()` call. For a compound body, animate the body or its frame. Changing an individual mesh part rebuilds that body. See [frame opacity](https://nvidia.github.io/elements/docs/scene/frame/#opacity) for examples and overlap behavior.

## Wait for a rendered frame

For a single capture, apply the changes and await `scene.renderComplete`. This replaces the per-frame submission event in the preview API. The promise includes initialization, current visible geometry loads, drawing, and GPU queue completion. An idle scene reuses its submitted frame. Regular playback incurs no GPU wait unless a caller requests one.

```ts
terrain.grid = grid;
await scene.renderComplete;
const point = scene.getClientPoint([0, 0, 1]);
```

Finish explicit asynchronous operations such as `await mesh.setTexture(bitmap)` before requesting the frame. Capture one frame at a time and keep borrowed data stable through completion. A later change can merge with a pending frame. A canceled load, disconnect, or device loss can reject the wait. Read the property again after recovery. Invalid layers follow the usual diagnostic rules. The browser controls display presentation. Wait separately for application work such as loading fonts and updating HTML.

Use `scene.ready` for initialization alone and a layer’s `loadComplete` when you only need to reuse its input. Use the camera change event for continuous camera tracking.

## A model with two joints

A model is the whole entity. A body owns a coordinate frame and rigid visual geometry, corresponding to a URDF
link. A joint names its parent and child bodies and defines their relative motion. Bodies and joints can remain
siblings in the DOM; explicit connections define the kinematic tree. Each model scopes body and joint names
independently, so a body and a joint can share a name, and two models can reuse internal names.

```html
<nve-scene aria-label="Articulated arm" style="height: 480px">
  <nve-scene-camera behavior="orbit" target="[0,0,1]" distance="4"></nve-scene-camera>
  <nve-scene-model name="arm">
    <nve-scene-body name="base"></nve-scene-body>
    <nve-scene-joint name="shoulder" parent="base" child="upper_arm" axis="[0,1,0]" value="0.3"></nve-scene-joint>
    <nve-scene-joint name="elbow" parent="upper_arm" child="forearm" axis="[0,1,0]" position="[0,0,1]" value="-0.6"></nve-scene-joint>
    <nve-scene-body name="upper_arm"><nve-scene-shape position="[0,0,0.5]" scale="[0.1,0.1,1]"></nve-scene-shape></nve-scene-body>
    <nve-scene-body name="forearm"><nve-scene-shape position="[0,0,0.4]" scale="[0.1,0.1,0.8]"></nve-scene-shape></nve-scene-body>
  </nve-scene-model>
</nve-scene>
```

```ts
import '@nvidia-elements/scene/model/define.js';
import '@nvidia-elements/scene/joint/define.js';
import '@nvidia-elements/scene/body/define.js';
import '@nvidia-elements/scene/camera/define.js';

const arm = document.querySelector('nve-scene-model')!;
arm.joints.set('elbow', -0.8); // radians, applied synchronously
arm.joints.set({ shoulder: 0.4, elbow: -0.8 }); // one lookup for every joint in the record
const tip = arm.bodies.get('forearm')?.getWorldPoint([0, 0, 0.8]);
```

Joint position and orientation define the origin in parent-body coordinates. The child body's world pose is
`parent body × joint origin × joint motion`. Root bodies inherit the model placement. Each child accepts one
incoming joint; missing bodies, competing connections, cycles, and a child `frame` override report
`joint-connection` and suppress the affected chain. Endpoints must name bodies in the same model scope.

Use `body.getWorldMatrix()`, `body.getWorldPoint()`, and `body.getLocalPoint()` for body-frame queries. An empty
body remains a valid reference frame. Other `nve-scene-frame` elements can attach sensors or tool frames
with `frame="forearm"`. Geometry offsets belong to shapes or geometry nodes inside the body.

This API represents visual geometry and kinematics. It does not simulate mass, inertia, or contact dynamics.
