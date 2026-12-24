---
{
  title: 'Interaction',
  description: 'Pick rendered geometry and route pointer interactions through a 3D scene.',
  layout: 'docs.11ty.js'
}
---

# Scene Interaction

## Routed interactions

{% api 'nve-scene-cubes' 'property' 'interactive' %}

{% api 'nve-scene' 'event' 'nve-scene-click' %}

{% api 'nve-scene' 'event' 'nve-scene-pointerenter' %}

{% api 'nve-scene' 'event' 'nve-scene-pointerleave' %}

{% example 'nve-scene' 'Interactions' %}

## Retained interactions

{% example 'nve-scene' 'InteractionsList' %}

See [record buffers](/docs/scene/record-buffers/) for publishing interaction-driven record changes.

## Request a pick

{% api 'nve-scene' 'method' 'pick' %}

Use finite browser viewport coordinates directly from the pointer event. Scene accounts for canvas position, size, and device pixel ratio.

```js
const hit = await scene.pick(pointerEvent.clientX, pointerEvent.clientY);

if (hit) {
  console.log(hit.element, hit.target, hit.worldPosition);
}
```

## Interpret target indices

The hit's `element` and `layer` both identify the owning layer. `worldPosition` is an immutable XYZ tuple in world coordinates. An instance index identifies a primitive, body, or mesh placement. Terrain reports a surface hit with no cell index. Later source or topology changes leave the pending pick's submitted indices and tuples intact.

```ts
function selectSource(hit: ScenePickHit) {
  switch (hit.target.kind) {
    case 'instance':
      return markers.at(hit.target.index);
    case 'label':
      return labels.at(hit.target.index);
    case 'point':
      return points.at(hit.target.index);
    case 'segment':
      return hit.target.vertexIndices.map(index => lineVertices.at(index));
    case 'triangle':
      return hit.target.vertexIndices.map(index => triangleVertices.at(index));
    case 'surface':
      return terrain;
  }
}
```

## Convert coordinates

{% api 'nve-scene' 'method' 'getClientPoint' %}

Use `getClientPoint()` with a frame to anchor an overlay to rendered geometry. Local and world projection both use the last color submission. Projection returns `null` until that submission matches the current canvas size. Map viewport coordinates in the application when the DOM rotates the canvas or applies perspective.

{% api 'nve-scene' 'property' 'renderComplete' %}

After changing the camera or geometry, await `scene.renderComplete` before projecting an overlay or capturing the scene. To follow camera movement, run the overlay update on `nve-scene-camera-change`. Wait for any separate HTML updates before capturing the page.

```js
await scene.renderComplete;
const point = scene.getClientPoint([2, 1, 0.5], { frame });
tooltip.hidden = point?.visibility !== 'visible';
if (point?.visibility === 'visible') {
  tooltip.style.transform = `translate(${point.clientX}px, ${point.clientY}px)`;
}
```

{% api 'nve-scene-frame' 'method' 'getLocalPoint' %}

Frame point conversions use current CPU transforms. Use them when you need to read an edit immediately.

```js
const localPoint = terrainFrame.getLocalPoint(hit.worldPosition);
if (localPoint) {
  const elevation = terrain.surfaceHeightAt(localPoint[0], localPoint[1]);
}
```

{% api 'nve-scene' 'method' 'getRay' %}

```js
// Intersect the world z = 0 plane.
const ray = scene.getRay(pointerEvent.clientX, pointerEvent.clientY);
if (ray && Math.abs(ray.direction[2]) > 1e-8) {
  const distance = -ray.origin[2] / ray.direction[2];
  const point = ray.origin.map((value, axis) => value + ray.direction[axis] * distance);
}
```

{% example 'nve-scene' 'CoordinateHelpers' %}

## Feature identity

Record buffers accept a uint32 scalar, a `Uint32Array`, or a descriptor for `featureIds`. The descriptor maps target `i` to `values[offset + floor(i / repeat) * stride]`. Optional validity bits mark absent IDs in least-significant-bit order. Assigning copies the arrays immediately. Reassign and publish the owning layer to capture updated IDs.

Primitive and mesh hits use instance indices. Connected-line segments use their starting vertex. Bodies, meshes, polygons, and terrain without instances expose a single `featureId`. The application owns the reverse index, selection state, and publication of color changes.

{% example 'nve-scene' 'FeatureIdentity' %}

```js
// Source identities publish with the owning layer's captured geometry.
lineVertices.featureIds = {
  values: new Uint32Array([1842, 1842, 1842, 1842, 2710, 2710]),
  stride: 2
};
lines.publish();

lines.addEventListener('nve-scene-click', event => {
  const inspectionRecord = inspections.get(event.detail.featureId);
  showInspectionRecord(inspectionRecord);
});
```
