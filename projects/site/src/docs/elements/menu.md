---
{
  title: 'Menu',
  description: 'Use NVIDIA Elements menus for accessible navigation and actions with keyboard controls, selected states, links, icons, scrolling, and nested dropdown patterns.',
  layout: 'docs.11ty.js',
  tag: 'nve-menu',
  associatedElements: ['nve-menu-group', 'nve-menu-item']
}
---

## Installation

{% install 'nve-menu' %}

## Selected

{% api 'nve-menu-item', 'property', 'selected' %}

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Selected' %}

## Current

{% api 'nve-menu-item', 'property', 'current' %}

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Current' %}

## Disabled

{% api 'nve-menu-item', 'property', 'disabled' %}

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Disabled' %}

## Command Availability

{% api 'nve-menu-item', 'property', 'commandUnavailable' %}

{% api 'nve-menu-item', 'method', 'refreshCommandAvailability' %}

## Content Slots

{% example '@nvidia-elements/core/menu/menu.examples.json' 'ContentSlots' %}

## Scroll

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Scroll' %}

## Dropdown

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Dropdown' '{ "inline": false, "height": "400px" }' %}

## Vertical Navigation

{% example '@nvidia-elements/core/menu/menu.examples.json' 'VerticalNavigation' %}

## Vertical Navigation Drawer

{% example '@nvidia-elements/core/menu/menu.examples.json' 'VerticalNavigationDrawer' '{ "inline": false, "height": "380px" }' %}

## Vertical Navigation Panel

{% example '@nvidia-elements/core/menu/menu.examples.json' 'VerticalNavigationPanel' %}

## Compact

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Compact' %}

## Menu Item Tooltip

{% example '@nvidia-elements/core/menu/menu.examples.json' 'ItemTooltip' %}

## Complex

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Complex' '{ "inline": false, "height": "300px" }' %}

## Links

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Links' %}

## Suffix Slot

{% example '@nvidia-elements/core/menu/menu.examples.json' 'Suffix' %}

## Danger Status

{% example '@nvidia-elements/core/menu/menu.examples.json' 'DangerStatus' %}

## Expanded Navigation

{% example '@nvidia-elements/core/menu/menu.examples.json' 'ExpandedNavigation' %}

## Border Background

{% example '@nvidia-elements/core/menu/menu.examples.json' 'BorderBackground' %}
