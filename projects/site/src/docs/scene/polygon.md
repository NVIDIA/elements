---
{
  title: 'Scene polygon',
  description: 'Polygon surfaces with concave boundaries, holes, and source-backed instances.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-polygon'
}
---

## Installation

{% install 'nve-scene-polygon' %}

Polygons default to `shading="unlit"` so overlay colors stay consistent across orientations. Set `shading="lit"` for a polygon that represents a physical surface.

## Buffer Source

{% example 'nve-scene-polygon' 'BufferSource' %}
