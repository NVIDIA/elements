---
{
  title: 'Scene height field',
  description: 'Uniform-grid terrain for Scene.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-heightfield'
}
---

## Installation

{% install 'nve-scene-heightfield' %}

## Capture a grid

Assign a grid and keep input unchanged until `loadComplete` settles:

```js
terrain.grid = { columns, rows, spacing, heights, colors };
await terrain.loadComplete;
```

## Publish changing samples

{% api 'nve-scene-heightfield' 'method' 'publish' %}

Assign `grid` once and await `terrain.loadComplete` before editing the arrays. When a new elevation scan covers the whole grid, update the samples and publish them together.

```js
heights.set(nextScan);
terrain.publish();
```

For a local correction, pass a rectangle in sample coordinates. The first column and row are both zero. The rectangle counts samples, including the ones along the outer edge of the grid. This example updates one elevation and its color on a grid with at least 11 columns and 21 rows.

```js
const column = 10;
const row = 20;
const index = row * columns + column;
heights[index] = 1.25;
colors.set([118, 185, 0, 255], index * 4);
terrain.publish({ column, row, width: 1, height: 1 });
```

You can reuse the input arrays and query the new surface as soon as `publish()` returns. Scene keeps edits outside the rectangle private to the caller. The renderer updates neighboring normals and reuses the existing triangle indices. For a screenshot or a pick against the updated surface, await `scene.renderComplete` after the last edit.

Keep dimensions, spacing, origin, and the presence of a color array fixed during publication. Assign `grid` again to change any of them. Publishing from the last accepted grid cancels a pending replacement. Wait for the replacement to finish first if you intend to edit the new grid.

## Robot Survey

{% example 'nve-scene-heightfield' 'RobotSurvey' %}

## Terrain Explorer

{% example 'nve-scene-heightfield' 'TerrainExplorer' %}

## Query terrain

{% api 'nve-scene-heightfield' 'method' 'heightAt' %}

{% api 'nve-scene-heightfield' 'method' 'normalAt' %}

{% api 'nve-scene-heightfield' 'method' 'slopeAt' %}

{% api 'nve-scene-heightfield' 'method' 'drape' %}

## Query the rendered surface

{% api 'nve-scene-heightfield' 'method' 'surfaceHeightAt' %}

{% api 'nve-scene-heightfield' 'method' 'surfaceNormalAt' %}

{% api 'nve-scene-heightfield' 'method' 'surfaceSlopeAt' %}

{% api 'nve-scene-heightfield' 'method' 'drapeToSurface' %}

```js
const height = terrain.surfaceHeightAt(localX, localY);
const normal = terrain.surfaceNormalAt(localX, localY);
const routeOnMesh = terrain.drapeToSurface(routePoints, 0.05);
```
