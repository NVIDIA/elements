---
{
  title: 'Detailset',
  description: 'Present sized viewport content at different levels of detail as users zoom.',
  layout: 'docs.11ty.js',
  tag: 'nve-viewport-detailset',
  associatedElements: ['nve-viewport-detail']
}
---

## Installation

{% install 'nve-viewport-detailset' %}

## Detail Thresholds

{% api 'nve-viewport-detailset', 'property', 'thresholds' %}

{% example '@nvidia-elements/viewport/detailset/detailset.examples.json' 'Thresholds' '{ "inline": false, "height": "500px" }' %}

## Application Rendering

{% api 'nve-viewport-detail', 'property', 'detailLevel' %}

{% api 'nve-viewport-detail', 'event', 'detail-level-change' %}

{% example '@nvidia-elements/viewport/detailset/detail.examples.json' 'Default' '{ "inline": false, "height": "520px" }' %}

## Interactive Content

{% example '@nvidia-elements/viewport/detailset/detailset.examples.json' 'InteractiveContent' '{ "inline": false, "height": "500px" }' %}

## Cooperative Activity

{% api 'nve-viewport-detail', 'property', 'eligible' %}

{% api 'nve-viewport-detail', 'event', 'eligibility-change' %}

{% example '@nvidia-elements/viewport/detailset/detail.examples.json' 'CooperativeActivity' '{ "inline": false, "height": "520px" }' %}

## Container

{% example '@nvidia-elements/viewport/detailset/detailset.examples.json' 'Container' '{ "inline": false, "height": "500px" }' %}
