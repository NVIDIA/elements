---
{
  title: 'Support',
  description: 'NVIDIA Elements support for frameworks and browsers, including the annual breaking release limit and one-year deprecation policy.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

## Libraries and Community

<section nve-layout="row gap:sm">
  <nve-button>
    <a href="{{ELEMENTS_REPO_BASE_URL}}" target="_blank">Repo</a>
  </nve-button>
  <nve-button>
    <a href="https://registry.npmjs.org" target="_blank">npm Package</a>
  </nve-button>
</section>

## Frameworks

Elements [supports a wide variety](https://custom-elements-everywhere.com) of JavaScript frameworks and libraries as well as vanilla JS. Read more at the [installation](/docs/integrations/installation/) page.

<section nve-layout="row gap:sm align:wrap">
  <nve-button>
    <a href="/docs/integrations/typescript/">{% svg-logo 'typescript' '18' %} TypeScript</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/lit/">{% svg-logo 'lit' '20' %} Lit</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/angular/">{% svg-logo 'angular' '20' %} Angular</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/vue/">{% svg-logo 'vue' '20' %} Vue</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/preact/">{% svg-logo 'preact' '20' %} Preact</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/nextjs/">{% svg-logo 'nextjs' '20' %} NextJS</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/react/">{% svg-logo 'react' '20' %} React</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/solidjs/">{% svg-logo 'solidjs' '18' %} SolidJS</a>
  </nve-button>
  <nve-button>
    <a href="/docs/integrations/installation/">{% svg-logo 'javascript' '18' %} JavaScript</a>
  </nve-button>
</section>

## Browsers

To enable and support cutting edge features for all users the primary browser support is Chrome.

<section nve-layout="row gap:sm">
  <nve-button>
    <a href="https://www.google.com/chrome/">{% svg-logo 'chrome' '20' %} Chrome</a>
  </nve-button>
</section>

If a polyfill reasonably supports a browser API then the team may add it to the optional polyfill bundle.

```typescript
import '@nvidia-elements/core/polyfills';
```

Changes to Elements that break browser compatibility follow the [versioning and deprecation policy](#versioning).

## Versioning

NVIDIA Elements follows [semantic versioning](https://semver.org/). See the [Changelog](/docs/changelog/) for changes in each release.

- Elements bundles breaking public API changes into at most one major release in any 12-month period.
- Elements supports a deprecated API for at least one year from the release that first marks it deprecated. Elements can remove the API in a breaking major release after that year.

Use the debug utility to list registered elements and identify the active versions at runtime.

```typescript
window.NVE_ELEMENTS.debug()
```

```json
{
  "versions": ["0.0.0"],
  "elementRegistry": {
    "nve-icon": "0.0.0",
    "nve-alert": "0.0.0",
    "nve-button": "0.0.0",
    "nve-input": "0.0.0",
    "nve-dropdown": "0.0.0",
    "nve-dialog": "0.0.0",
  },
  "i18nRegistry": {
    "close": "close",
    "expand": "expand",
    "sort": "sort",
    "show": "show",
    "hide": "hide",
    "loading": "loading"
  }
}
```
