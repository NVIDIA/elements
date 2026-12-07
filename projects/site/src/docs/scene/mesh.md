---
{
  title: 'Scene Mesh',
  description: 'Indexed custom mesh geometry for Scene.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-mesh'
}
---

## Installation

{% install 'nve-scene-mesh' %}

## Buffer source

Standalone geometry uses one identity placement by default. Assign a MarkerBuffer for large instance sets or a JSON source attribute for small, static sets. For frequently changing overlays that need range updates or triangle-level picking, use [Scene Triangles](/docs/scene/triangles/).

{% example 'nve-scene-mesh' 'BufferSource' %}

## Load a file

{% api 'nve-scene-mesh' 'property' 'src' %}

{% example 'nve-scene-body' 'LoadGeometry' %}

## Replace complete geometry

{% api 'nve-scene-mesh' 'property' 'geometry' %}

```js
const positions = new Float32Array([
  0, 0, 0,
  2, 0, 0,
  0, 2, 0,
  2, 2, 0
]);
const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);

mesh.geometry = { indices, positions };
```

Keep input arrays unchanged until `loadComplete` settles:

```js
mesh.geometry = { indices, positions };
await mesh.loadComplete;
```

## Publish reused arrays

{% api 'nve-scene-mesh' 'method' 'publishGeometry' %}

Pass `source` to replace the producer array for an attribute. Edits outside the selected range stay unpublished through device recovery. If you publish more than once before a frame, Scene retains every changed range. Scene validates only the specified records for valid geometry and checks the complete result when repairing invalid geometry.

Preserving an existing renderer or body snapshot requires one full attribute copy. Large copies run in bounded asynchronous chunks, and publications share the pending copy while the renderer uses the last ready snapshot. A complete attribute replacement without a range uses the synchronous capture limit.

Index edits update topology. Position edits refresh generated normals when the mesh has no authored normals. Indexed flat geometry can require a full derived-attribute upload after a partial edit.

```js
positions[8] = 0.75;
mesh.publishGeometry({ attribute: 'positions', start: 2, count: 1 });
```

{% example 'nve-scene-mesh' 'GeometryUpdates' %}

## Capture a texture

{% api 'nve-scene-mesh' 'method' 'setTexture' %}

The promise resolves with `applied`, `superseded`, or `failed`. Close the input bitmap after it settles. Replacing or clearing a texture releases Scene's owned capture. You can capture a texture before connecting the mesh or initializing a GPU device. Scene retains its CPU capture across disconnection and uses it to rebuild GPU resources during recovery.

Geometry replacement preserves materials, textures, and instance data. If the replacement has no UV coordinates, Scene keeps the texture capture, warns, and resumes sampling it when valid UV coordinates return.

```js
const input = await createImageBitmap(image);
try {
  const result = await mesh.setTexture(input);
  if (result.status === 'failed') {
    await mesh.setTexture(null);
  }
} finally {
  input.close();
}
```

{% example 'nve-scene-mesh' 'TextureCapture' %}
