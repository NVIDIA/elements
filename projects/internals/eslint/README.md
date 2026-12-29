# @internals/eslint

Shared ESLint configuration and custom rules for the Elements monorepo. Every project consumes its configs from here so TypeScript, JSON, HTML, and CSS lint behavior stays consistent.

Nothing in this package ships to npm. The `@internals/*` prefix marks it as workspace-private.

## Layout

```
src/
├── configs/         # Flat ESLint configs: typescript.js, json.js, html.js, css.js
├── local/           # Custom rules
│   ├── utils.js     # Shared AST helpers (walk, normalize, findEnclosingClass)
│   ├── require-*.js
│   ├── example-*.js
│   ├── no-*.js
│   └── *.test.js    # RuleTester + node:test, next to each rule
└── index.js         # Re-exports configs for consumers
```

Rules live as ESM default-exports of `Rule.RuleModule`. Tests run via `node --test src/local/*.test.js` against ESLint's `RuleTester`.

## Consuming

Each project's `eslint.config.js` imports the flat configs from `@internals/eslint`:

```js
import { browserTypescriptConfig, libraryConfig, litConfig, jsonConfig } from '@internals/eslint';
export default [...browserTypescriptConfig, ...libraryConfig, ...litConfig, ...jsonConfig];
```

The browser TypeScript config includes the layout rules. Spread `performanceConfig` to enable every performance rule for production TypeScript. Spread `layoutPerformanceConfig` to enable just the layout rules with another typed parser configuration.

```js
import { browserTypescriptConfig, performanceConfig } from '@internals/eslint';

export default [...browserTypescriptConfig, ...performanceConfig];
```

Plugin namespaces (`local-typescript`, `local-performance`, `local-html`, `local-css`, `local-json`) register the custom rules inside those configs.

The browser and Node.js presets use `local-javascript/no-namespace-imports` and `local-typescript/no-namespace-imports` to reject runtime namespace imports such as `import * as utils from './utils.js'`. Use named imports so bundlers can identify unused exports. TypeScript removes `import type * as` from the generated JavaScript, so the rule allows it. Monaco disables the TypeScript rule in its project config.

## Authoring a new rule

1. Add `src/local/<rule-name>.js` that exports a `Rule.RuleModule`. Reach for `utils.js` for walking and class-lookup helpers.
2. Add `src/local/<rule-name>.test.js` using `RuleTester` + `node:test`. Cover at least one valid and one invalid case per `messageId`.
3. Register the rule in the matching `src/configs/*.js` file under the `local-<lang>` plugin and set its severity in the `rules` block.
4. Run `pnpm run test` from this package.

---

## Rule catalog

Grouped by the config that enables them.

### TypeScript rules (plugin `local-typescript`)

Applied to `src/**/*.ts`, `src/**/*.tsx`, test files, and `*.examples.ts`.

- **`no-jsdoc-implementation-values`**. Flags CSS dimensions, color literals, and explicit default values in source JSDoc. Describe how callers use the API and keep implementation values in CSS or JavaScript. The rule skips `@example` tags and fenced examples.

**Component API shape**

- **`require-component-metadata`**. Every component class must declare `static readonly metadata = { tag: 'nve-*', version }`. Flags missing metadata, missing fields, or tags that do not start with `nve-`.
- **`local/element-description-length`**. The Lit config requires a custom element's `@description` to contain 100–250 characters. Line breaks and runs of whitespace count as one space.
- **`require-element-definitions`**. `nve-*` elements referenced in a component's template must appear in that component's `static elementDefinitions` so scoped registration works.
- **`require-internal-host`**. Each component's render root must carry the `internal-host` attribute so CSS parts and internal styling resolve correctly.
- **`require-composed-events`**. Any `CustomEvent` dispatched with `bubbles: true` must also set `composed: true`. Shadow DOM boundary crossing stays opt-in.
- **`reserved-property-names`**. Disallows `@property` / `@state` / `@event` names that collide with `HTMLElement` prototype keys, ARIA attributes, or native event handlers (case-insensitive).
- **`reserved-event-names`**. Disallows custom event names that collide with native HTMLElement events (`click`, `change`, `load`, …).
- **`primitive-property`**. Public `@property` members must use primitive types. The rule rejects `Array` and `Object` except for the `commandForElement`, `data`, `i18n`, and `stepSizes` conventions.
- **`stateless-property`**. The rule disallows `this.<publicProperty> = ...` assignments so public API stays read-only inside the component. `hidden` and `value` can still mutate for standard-element parity.

- **`local/require-host-cssprop`**. Reports an error when a public custom property declared on `:host` lacks a matching component `@cssprop` tag. The rule reads stylesheets imported into `static styles` and static Lit CSS templates. It excludes `--state-color-base`, private properties prefixed with `--_`, and theme tokens prefixed with `--nve-ref-` or `--nve-sys-`. The rule runs in projects that enable `litConfig`.
- **`local/require-slot-jsdoc`**. Reports an error when an unnamed or statically named `<slot>` in a component's Lit template lacks a matching class JSDoc tag. Use `@slot - Description` for an unnamed slot or `@slot name - Description` for a named slot. The rule runs only on library implementation files and skips `anchor` and runtime names. A named slot is exempt when a child in the same project lists the component in `metadata.parents` and assigns the slot through `@hostAttr()` or a literal `this.slot` assignment in `connectedCallback()`.

**Lifecycle resource cleanup**

- **`require-listener-cleanup`**. `addEventListener` inside `connectedCallback` must have a matching `removeEventListener` in `disconnectedCallback` (same target + event, by source text). Forbids `addEventListener` in the `constructor` since it runs once and `this.shadowRoot` stays `null`. Performs a depth-1 follow-through into private-method helpers (`this.#setupX()`) called from lifecycles.
- **`require-observer-cleanup`**. Flags `new (Resize|Mutation|Intersection|Performance)Observer(...)` whose result stays syntactically unreachable (for example `new ResizeObserver(fn).observe(this)`). Once the code assigns the observer to a field or pushes it into an array, the rule trusts the programmer for disposal.
- **`require-timer-cleanup`**. Flags `setInterval` without a stored handle (unstoppable), and `setInterval`/`setTimeout` stored on `this.foo`/`this.#foo` without a matching `clearInterval`/`clearTimeout` anywhere in the class. The rule leaves `setTimeout` one-shots without a stored handle untouched.

**Tests**

- **`require-unit-test`**. TypeScript implementation files must have a sibling `.test.ts` file, such as `utils.test.ts` for `utils.ts`. Both TypeScript configs enable this as an error. The rule skips declaration files, tests (including specialized test suites), test helper directories (`test`, `tests`, `__tests__`), files under `src/scripts/`, examples, `define.ts`, and `bundle.ts`. Empty modules and modules containing only imports, re-exports, type declarations, or static data also pass. Static data includes literal constants, nested arrays and objects, and default exports, with support for type annotations, `as const`, and `satisfies`. Built-in `Set` and `Map` constructors with literal array contents also pass, including array spreads of named or default imports. The rule treats those imported lists as data without inspecting their source modules. Calls, custom or shadowed constructors, callbacks, `get` properties, and other references or spreads still require tests. An `index.ts` with implementation code still requires a test. Specialized suites such as `.test.visual.ts` do not replace the unit test. This checks file existence, so it does not establish test coverage or test quality.
- **`require-fixture-cleanup`**. When a `describe` block's `beforeEach` calls `createFixture`, a sibling or ancestor `afterEach` must call `removeFixture`. Prevents DOM pollution across test suites.
- **`require-element-stable`**. `expect(...)` assertions on component state must follow `elementIsStable(...)` so Lit renders settle before reads.
- **`require-test-completeness`**. Every component source file must have its five sibling test files: `.test.ts`, `.test.axe.ts`, `.test.visual.ts`, `.test.ssr.ts`, `.test.lighthouse.ts`.

Use normal ESLint file overrides for project-specific exceptions. After adding or removing a test file, run ESLint without `--cache` so it checks the sibling file again.

**Source hygiene**

- **`max-jsdoc-length`**. Caps JSDoc on class fields, methods, constructors, `get`/`set` accessors, auto-accessors, and constructor parameter properties at 400 characters. Counts tags and Markdown after stripping comment markers, leading stars, and repeated whitespace. Class descriptions and standalone functions remain outside its scope. Configure `{ maxLength: 400 }` to change the limit. The shared config enables warnings while existing long descriptions migrate; the rule never truncates comments automatically.
- **`no-dead-code`**. Flags commented-out imports, exports, declarations, control-flow, and test blocks. The project currently sets this to `warn` during cleanup.
- **`no-deep-class-inheritance`**. Limits class inheritance chains to two superclass hops by default, stopping at configured `allowedRoots` such as `HTMLElement` and `LitElement`.
- **`require-spdx-header`**. Every source file must start with the two-line SPDX header (`SPDX-FileCopyrightText` copyright + `SPDX-License-Identifier: Apache-2.0`). The rule accepts any 4-digit year; auto-fix preserves an existing year and falls back to the current year only when inserting a header from scratch.

### Example rules (plugin `local-typescript`, files `**/*.examples.ts`)

Applied on top of the TypeScript ruleset for example files.

- **`example-metadata`**. Validates JSDoc on exported examples. `@summary` must exist, stay at or under 400 characters, avoid links and placeholder phrasing, avoid visual-language descriptors, and `@tags` must match allowed UX-guidance tags.
- **`example-naming`**. Example export names must use `PascalCase`, stay at or under 6 words, and avoid the component name prefix and blocklisted words like `Example` or `TestCase`.
- **`example-template-size`**. Limits examples to 4,000 characters for components and 10,000 for patterns. The count skips leading spaces and tabs on each line.
- **`example-css-quality`**. Caps custom CSS at 10% of the template length after removing leading spaces and tabs from each line. The CSS count excludes sizing declarations.
- **`example-approved-domains`**. External URLs in example templates must resolve to approved domains (`nvidia.com`, `github.com`) or stay relative.

### Browser JavaScript and TypeScript rules

- **`no-style-element-creation`**. Flags `document.createElement('style')` and direct calls on `globalThis.document`, `window.document`, and `self.document`. Create a `CSSStyleSheet` and add it to `adoptedStyleSheets` on the document or shadow root.

### HTML and template rules (plugin `local-html`)

Applied to Lit template tagged literals via `@html-eslint/parser`.

- **`no-invalid-css-parts`**. `part` attributes may only appear on `nve-*` elements. Internal parts prefixed with `_` (for example `_internal-host`) stay allowed.
- **`required-css-parts`**. Slotted `nve-*` elements in a template must expose a `part` so consumers can style them.

### CSS rules (plugin `local-css`)

Applied to `src/**/*.css`.

- **`no-host-margin`**. Disallows `margin`, `margin-top/right/bottom/left`, and the logical `margin-block`/`margin-inline` variants on `:host`. External spacing belongs to the consumer.

### JSON rules (plugin `local-json`)

Applied to `package.json` files.

- **`no-unpinned-dependency-ranges`**. Private workspace packages must pin dependency versions (no `^` or `~`). Published packages must use ranges for runtime dependencies and pin their dev dependencies. `catalog:` and `catalog:publish` references have their own rules per publish state.

### Build and bundle rules

- **`no-missing-bundle-registration`**. A component that ships a `define.ts` must also appear in `src/bundle.ts` so the CDN bundle registers it.
- **`no-missing-bundle-test`**. Every component registered by `src/bundle.ts` must also appear in the Lighthouse direct-import benchmark. The required `lighthouseTestFile` option names the project's combined Lighthouse test file.

### Performance rules

The browser TypeScript config and both performance configs enable these layout rules as errors for production TypeScript files.

- **`no-layout-read-after-dom-write`**. Flags the first geometry read reachable after a supported DOM write. This includes branches, loop iterations, and inline synchronous array `forEach` callbacks. The warning points to a preceding write. Batch measurements before writes when the measurement can use the previous layout.
- **`no-layout-read-in-render`**. Flags reads of DOM geometry in a Lit `render()` method and its inline synchronous array callbacks. Measure separately and pass the result to rendering through component state.

Use Chromium render tests for effects across arbitrary calls or callbacks and for the rendering cost of a full interaction. Lit's `updateComplete` resolves after the Lit update, which can precede browser layout.

The `performanceConfig` enables these additional rules as errors for production TypeScript files.

- **`prefer-direct-typed-array-iteration`**. Avoids `Array.from(typedArray)` copies before operations such as `some`, `find`, and `forEach` that do not transform the array.
- **`require-animation-frame-cleanup`**. Requires a class that stores an animation frame handle to cancel that handle.
- **`require-observer-disconnect`**. Requires observers stored on class fields to call `disconnect()`. The rule recognizes standard observer constructors and the repository's observer factory names.
- **`no-inline-gpu-upload-allocation`**. Flags typed arrays and other buffer sources constructed directly in WebGPU `writeBuffer` and `writeTexture` calls.
- **`no-hot-path-collection-allocation`**. Flags collection-producing array operations, collection constructors, `Array.from`, and array spread inside explicit or recognized renderer hot paths.
- **`no-hot-path-buffer-allocation`**. Flags typed arrays, `ArrayBuffer`, and `DataView` construction inside explicit or recognized renderer hot paths.
- **`no-gpu-upload-in-loop`**. Flags direct WebGPU queue uploads inside loops and collection callbacks so callers batch work before crossing the browser boundary.
- **`require-gpu-resource-cleanup`**. Requires owning classes to destroy buffers, textures, and query sets retained on class fields.

Add `@hotPath` to a function or method to opt it into hot-path allocation checks. The rules also treat methods beginning with `draw`, `prepare`, or `render` on classes whose names end in `Renderer` as hot paths.
