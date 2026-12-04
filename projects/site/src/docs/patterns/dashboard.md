---
{
  title: 'Dashboard Patterns',
  description: 'Dashboard patterns built with NVIDIA Elements: KPI cards, monitoring grids, and drill-down detail views.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

## Dashboard

{% example '@internals/patterns/dashboard.examples.json', 'TrainingMonitor' %}

## Project Board

{% example '@internals/patterns/dashboard.examples.json', 'ProjectBoard' '{ "height": "540px" }' %}
