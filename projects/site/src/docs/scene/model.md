---
{
  title: 'Scene Model',
  description: 'An entity frame grouping scoped bodies and joints.',
  layout: 'docs.11ty.js',
  tag: 'nve-scene-model'
}
---

## Installation

{% install 'nve-scene-model' %}

A model groups rigid bodies and their joint connections. Bodies own named coordinate frames and geometry; joints identify parent and child bodies. Body frame names and joint names occupy separate namespaces, scoped to the nearest model. Two models can reuse internal names. The model pose places its root bodies.

Unqualified frame and mimic references search the nearest model first, then enclosing models and the scene. Use a qualified path such as `arm/tcp` to address a frame from outside its model. Nested model names extend the path with `/`. Name each model on a qualified path. Referencing members through an unnamed scope reports `model-name`.

Use each body's geometry or mesh inputs to load files. Removing or hiding the model follows the DOM lifecycle, and each body retains its picking identity and instance source.

## Joint access

{% api 'nve-scene-model' 'property' 'joints' %}

Pass a record to set more than one joint with one membership lookup. The record has the same shape that `values()` returns.

```js
arm.joints.set({ shoulder: 0.4, elbow: -0.8 });
```

## Body access

{% api 'nve-scene-model' 'property' 'bodies' %}

```js
const tip = arm.bodies.get('forearm')?.getWorldPoint([0, 0, 0.8]);
```

## Body tint

{% api 'nve-scene-model' 'property' 'tint' %}

## Animated arm

{% example 'nve-scene-model' 'RobotArmAnimated' %}

See [frames](/docs/scene/frame/) for transform authority and [joints](/docs/scene/joint/) for motion and limits.
