---
{
  title: 'Scene Cubes',
  description: 'Source-backed cube instances for a Scene.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-cubes'
}
---

## Installation

{% install 'nve-scene-cubes' %}

## Buffer Source

Packed CubeBuffer records and JSON sources use the same fields. Position defaults to the origin, orientation defaults to the identity XYZW quaternion, and size defaults to `[1, 1, 1]` for the full local width, depth, and height.

{% example 'nve-scene-cubes' 'BufferSource' %}

## Shading

Use `shading="lit"` to distinguish faces or `shading="unlit"` when color represents a measurement or category. Orbit the camera to compare the two cubes. Both use the same green.

{% example 'nve-scene-cubes' 'Shading' %}

{% api 'nve-scene-cubes' 'property' 'shading' %}

## Streaming

{% example 'nve-scene-cubes' 'Streaming' %}

## Volumes and Outlines

{% example 'nve-scene-cubes' 'Volumes' %}

## Performance

{% example 'nve-scene-cubes' 'Performance' '{ "inline": false, "height": "600px" }' %}
