---
{
  title: 'List Box',
  layout: 'docs.11ty.js',
  tag: 'nve-listbox'
}
---

## Installation

{% install 'nve-listbox' %}

## Single selection

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'Default' %}

## Multi-select

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'Multiple' %}

## Inline

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'VerticalInline' %}

## Selection indicators

{% api 'nve-listbox' 'property' 'noIndicator' %}

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'NoIndicator' %}

### Images

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'Images' %}

## Form

{% example '@nvidia-elements/core/listbox/listbox.examples.json' 'Form' %}

## Browser support

<nve-alert status="warning">Chrome 145 and later support</nve-alert>

Chrome 145 and later support the custom CSS style/card look. Other browsers can display the control as a classic list box with the same select values and plain option text. Use `max-block-size` on the select to limit the height of a long card list. The native `size` attribute sets the visible row count in the classic list box.
