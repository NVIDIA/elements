# @nvidia-elements/markdown

NVIDIA Design System and UI Agent Harness for AI/ML Factories, Robotics, and Autonomous Vehicles.

A Web Component for rendering markdown content with full styling support.

- [Documentation](https://NVIDIA.github.io/elements/docs/markdown/)
- [Changelog](https://NVIDIA.github.io/elements/docs/changelog/)
- [GitHub Repo](https://github.com/NVIDIA/elements)
- [npm](https://www.npmjs.com/package/@nvidia-elements/markdown)

## Getting Started

```bash
npm install @nvidia-elements/markdown
```

## Usage

### Markdown Content (via source property)

Perfect for dynamic content and programmatic updates:

````html
<nve-markdown source="# Hello World

This is **bold** and *italic* text with a [link](https://example.com).

- List item 1
- List item 2

```javascript
const code = 'example';
```"></nve-markdown>
````

```javascript
// Programmatic updates
const element = document.querySelector('nve-markdown');
element.source = '# Updated Content\n\nNew markdown content here.';
```

### Trusted HTML

The component displays raw HTML as text by default in both `source` and slotted templates. For trusted content that uses HTML, add the `allow-html` attribute or set `element.allowHtml = true`. The component inserts that HTML without sanitizing it.

## Features

- **Markdown Parsing** - Full markdown support with syntax highlighting, links, lists, and more
- **Two Input Modes** - Supply Markdown through the `source` property or a slotted `<template>`
- **Performance Optimized** - Lazy-loaded markdown parser for better initial load times
- **Design System Integration** - Styled with NVE design tokens and CSS custom properties

## NVIDIA Elements Skill

Install the Elements agent skill with the open [skills](https://www.skills.sh/nvidia/elements/elements) CLI:

```shell
npx skills add https://github.com/nvidia/elements --skill elements
```
