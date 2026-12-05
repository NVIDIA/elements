---
{
  title: 'Stateless',
  description: 'Use application-owned state and user interaction events to keep NVIDIA Elements components controllable.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

## Application-owned state

Design leaf components so applications can own their public state. Properties and attributes determine what the component renders. Events report what the user requests, and the application decides how to respond.

An accordion renders its current state from `expanded`. Set the attribute in HTML to start open. When the user activates the header, the accordion emits `open` or `close` according to its current state. The application can apply its own rules before updating `expanded`.

```html
<nve-accordion id="build-details" expanded>
  <nve-accordion-header>Build details</nve-accordion-header>
  <nve-accordion-content>All checks passed.</nve-accordion-content>
</nve-accordion>

<script type="module">
  import '@nvidia-elements/core/accordion/define.js';

  const accordion = document.querySelector('#build-details');

  accordion.addEventListener('open', event => {
    if (event.target === accordion) {
      accordion.expanded = true;
    }
  });
  accordion.addEventListener('close', event => {
    if (event.target === accordion) {
      accordion.expanded = false;
    }
  });
</script>
```

Setting `expanded` updates the rendered content and its accessibility state without emitting another `open` or `close` request. Use this pattern to keep the application in control of the same state it supplies to the component. To let the accordion manage its expansion on activation, opt in with `behavior-expand`. See [Accordion](/docs/elements/accordion/).

The `--close` invoker command sets `expanded` to `false` before emitting `close`, even with `behavior-expand` off. If the application must approve a close first, handle the request in the application and set `expanded` after approval.

Use HTML to prototype each visual state and keep intent events tied to user actions. See [custom element event best practices](https://web.dev/custom-elements-best-practices/#events).
