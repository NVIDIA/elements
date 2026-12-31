---
{
  title: 'Scene',
  description: 'WebGPU-backed declarative 3D scenes for NVIDIA Elements.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene'
}
---

## Installation

{% install 'nve-scene' %}

## Streaming instances

See [record buffers](/docs/scene/record-buffers/) for source construction, publication, and cache guidance.

{% example 'nve-scene-cubes' 'Streaming' %}

## Surface colors

Use [lit shading](/docs/scene/cubes/#shading) to show the shape of equipment. Choose `shading="unlit"` to keep the color of a temperature or status independent of surface orientation. Both modes preserve textures, tint, opacity, and picking. Changing modes reuses the geometry.

Markers, meshes, bodies, and heightfield layers default to `lit`. Polygons default to `unlit`. Set shading on the body for all its parts. Points, lines, triangles, labels, and outlines already draw without lighting.

## Edge smoothing

{% api 'nve-scene' 'property' 'antialias' %}

Set `antialias="msaa"` to smooth diagonal edges and thin outlines. Scene takes four samples per pixel for opaque and translucent geometry. Picking still tests the pixel center, so a partially covered edge can miss.

The default, `none`, uses one sample per pixel. The four-sample mode increases GPU memory use and rendering work, especially on high-resolution displays. Switching modes rebuilds GPU resources. Wait for `scene.renderComplete` before capturing the result.

{% example 'nve-scene' 'Antialias' %}

## Overlapping volumes

{% example 'nve-scene-cubes' 'Volumes' %}

## Compose bodies

{% example 'nve-scene-body' 'Default' %}

See [Scene Body](/docs/scene/body/) for geometry and file loading.

## Camera

Use [bounds queries and explicit camera fitting](/docs/scene/camera/#bounds-and-camera-fitting) to frame selected spatial content. To place annotations or preview another viewpoint, [project points with an explicit camera state](/docs/scene/camera/#preview-a-camera-view).

{% example 'nve-scene-camera' 'BehaviorFollow' %}

## Application replay

{% example '@nvidia-elements/scene/scene/replay.examples.json' 'EpisodeReplay' '{ "inline": false, "height": "700px" }' %}

## Readiness and failures

{% api 'nve-scene' 'property' 'ready' %}

{% api 'nve-scene' 'event' 'nve-scene-error' %}

See [coordinate frames](/docs/scene/frame/), [record buffers](/docs/scene/record-buffers/), and [interaction](/docs/scene/interaction/) for snapshot-driven integration.
