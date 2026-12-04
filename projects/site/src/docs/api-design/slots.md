---
{
  title: 'Slots',
  description: 'Slot design patterns for NVIDIA Elements: default versus named slots, fallback content, and accessibility for projected DOM.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

Slots enable rendering dynamic content into the template of a given element.

📘 Tip: general rule, if the text is visible to the user then likely the API should use a Slot.

📘 Tip: slot projection of text content, enables apps to use i18n strategy of their choice

## Flexibility

Slots provide flexibility for content controlled by the host application that a specific element API cannot guarantee to represent accurately.

```html
<nve-alert status="success">
  <p nve-text="body">Hello <strong>There</strong>!</p>
</nve-alert>
```

## Composition

Slots enable an easy way for component composition and decoupling from precise use cases that are application specific. This also decouples layout behaviors such as icon and button placement, giving the application control on DOM ordering.

```html
<nve-card>
  <nve-card-header>
    <h3 nve-text="heading">Plugin</h3>
    <a href="#">Learn More</a>
  </nve-card-header>
  <nve-card-content>
    <p nve-text="body">Cool new plugin features!</p>
  </nve-card-content>
  <nve-card-footer>
    <nve-button>Enable</nve-button>
  </nve-card-footer>
</nve-card>
```

When a dedicated child element has a fixed structural role, let it assign its own slot. For example, `nve-accordion-header` assigns itself to the accordion's `header` slot. See [Accordion](/docs/elements/accordion/).

## Prefix, main content, and suffix

For a component with primary content and optional content around it, render three slots in logical reading order. Use `prefix` for preceding content, the unnamed default slot for the main content, and `suffix` for following content. Document `prefix` and `suffix` as public composition points so consumers can supply their own markup. Use logical positioning so they follow the text direction.

```html
<slot name="prefix"></slot>
<slot></slot>
<slot name="suffix"></slot>
```

In a tag, a decorative icon can precede the label and a count can follow it. The label goes directly inside `nve-tag`. See [Tag](/docs/elements/tag/#slotted-color).

```html
<nve-tag>
  <nve-icon slot="prefix" name="person" size="sm" aria-hidden="true"></nve-icon>
  Reviewers
  <nve-dot slot="suffix" size="sm">3</nve-dot>
</nve-tag>
```

## Rendering

Composition based APIs also provide flexibility for the host application to choose the most appropriate render strategy for large lists of elements. For example, a tree view component can have hundreds or thousands of potential nodes of varying complexity.

```html
<nve-tree>
  <nve-tree-node>item</nve-tree-node>
  <nve-tree-node>item</nve-tree-node>
  <nve-tree-node>item</nve-tree-node>
</nve-tree>
```

```html
<nve-tree>
  <nve-tree-node>item</nve-tree-node>
  <nve-tree-node>item</nve-tree-node>
  <nve-tree-node expanded>
	<nve-tree-node>item</nve-tree-node>
    <nve-tree-node>item</nve-tree-node>
    <nve-tree-node>item</nve-tree-node>
  </nve-tree-node>
</nve-tree>
```

By leveraging composition the host application has full render control in their native framework API.

```html
<!-- Angular -->
<nve-tree>
  <nve-tree-node *ngFor="let item of items">{{item.id}}</nve-tree-node>
</nve-tree>
```

```tsx
// JSX
<nve-tree>
  {items.map(item => <nve-tree-node>{item.id}</nve-tree-node>)}
</nve-tree>
```

This enables full control of conditional rendering of tree nodes as well as more advanced features like lazy and virtual scrolling.

```html
<!-- Angular, only create nodes if the item meets a certain condition -->
<nve-tree>
  <ng-container *ngFor="let item of items">
    <nve-tree-node *ngIf="item.active">{{item.id}}</nve-tree-node>
  </ng-container>
</nve-tree>
```
