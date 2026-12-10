---
{
  title: 'Data Grid Draggable Columns',
  description: 'Reorder columns in NVIDIA Elements Data Grid with drag handles and keyboard movement while keeping headers and row cells aligned.',
  layout: 'docs.11ty.js',
  tag: 'nve-grid',
  hideStatus: true
}
---

## Draggable columns

For modular builds, import the grid and the column drag feature.

```js
import '@nvidia-elements/core/grid/define.js';
import '@nvidia-elements/core/grid/draggable-columns/define.js';
```

{% api 'nve-grid' 'property' 'draggableColumns' %}

{% example '@nvidia-elements/core/grid/grid.examples.json' 'DraggableColumns' %}

## Drop requests

{% api 'nve-grid' 'event' 'draggable-drop' %}
