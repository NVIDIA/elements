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

## Streaming

{% example 'nve-scene-cubes' 'Streaming' %}

## Volumes and Outlines

{% example 'nve-scene-cubes' 'Volumes' %}

## Performance

{% example 'nve-scene-cubes' 'Performance' '{ "inline": false, "height": "600px" }' %}
