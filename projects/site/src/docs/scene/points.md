---
{
  title: 'Scene Points',
  description: 'Streamed point geometry for Scene.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-points'
}
---

## Installation

{% install 'nve-scene-points' %}

## Scatter Plot

{% example 'nve-scene-points' 'ScatterPlot' %}

## Size Units

{% api 'nve-scene-points' 'property' 'sizeUnit' %}

{% example 'nve-scene-points' 'SizeUnits' %}

## Point appearance

Use the default square for dense scans. Set `shape="circle"` for round samples. Set `softness` to the fraction of the radius that fades to transparent. For example, `0.25` keeps the inner 75% solid. A value of `1` starts the fade at the center. Squares ignore softness. Picking follows the visible shape, including the soft edge.

Use `min-size` and `max-size` to limit projected diameters in CSS pixels as the camera moves. Zero, negative, or invalid values disable the corresponding limit. The minimum wins if the limits conflict. World bounds use the original world sizes and exclude screen adjustments.

For a different diameter per detection, assign a `Float32Array` to `sizes`. Scene copies the values and uses the layer’s `sizeUnit`. Missing entries use `size`. Values must be finite and positive. The mapping follows record indices across publications and source changes. Assign `null` to clear it.

The example shares one buffer between detection centers and uncertainty circles. Zoom to see the centers stay fixed in pixels while the uncertainty circles scale within their limits.

{% example 'nve-scene-points' 'Uncertainty' %}

### Shape

{% api 'nve-scene-points' 'property' 'shape' %}

### Softness

{% api 'nve-scene-points' 'property' 'softness' %}

### Lower size limit

{% api 'nve-scene-points' 'property' 'minSize' %}

### Upper size limit

{% api 'nve-scene-points' 'property' 'maxSize' %}

### Individual sizes

{% api 'nve-scene-points' 'property' 'sizes' %}

### Cost

The default point record still uses 16 bytes. Only `sizes` adds a vertex buffer with four bytes per allocated point. Changing shape, softness, or projected limits leaves geometry intact. Soft circles use the transparency pass even when the source colors are opaque.
