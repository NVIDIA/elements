---
{
  title: 'Testing Guidelines',
  description: 'Choose a test for component behavior, accessibility, visual output, SSR, rendering, or performance in NVIDIA Elements.',
  layout: 'docs.11ty.js'
}
---

# {{ title }}

The Elements library uses unit, accessibility, visual, SSR, and performance tests to verify component behavior. All tests follow consistent patterns and use shared utilities from `@internals/testing` and `@internals/vite`.

## Running Tests

Run test scripts from the project directory. Check the project's `DEVELOPMENT.md` for available commands.

```shell
# Unit tests
pnpm run test

# Single test suite
pnpm run test -- src/badge/badge.test.ts

# Accessibility tests
pnpm run test:axe

# Browser benchmarks
pnpm run test:bench

# Sustained browser workloads (Core, Viewport, and Scene)
pnpm run test:performance

# Lighthouse page audits
pnpm run test:lighthouse

# Render regression tests (Core)
pnpm run test:render

# WebGPU rendering tests
pnpm run test:webgpu

# Visual regression tests
pnpm run test:visual

# SSR tests
pnpm run test:ssr
```

## Test Types

- [Unit tests (`.test.ts`)](/docs/internal/guidelines/testing-unit/) check behavior, including the correctness of measurement tools.
- [Accessibility tests (`.test.axe.ts`)](/docs/internal/guidelines/testing-accessibility/) check accessibility with axe-core.
- [Visual regression tests (`.test.visual.ts`)](/docs/internal/guidelines/testing-visual/) compare Playwright screenshots.
- [SSR tests (`.test.ssr.ts`)](/docs/internal/guidelines/testing-ssr/) check server rendering compatibility.

### Choosing a performance test

Choose the suite by the question the test answers. For example, a grid can have a benchmark, a rendering test, and a sustained workload.

| Question                                                                                      | File suffix            | Example                                                                 |
| --------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------- |
| How fast is one repeatable operation?                                                         | `.test.bench.ts`       | Measure the cost of updating a grid row.                                |
| How much work does Chromium do during an interaction?                                         | `.test.render.ts`      | Count layouts and style recalculations after a batch of grid edits.     |
| Does the renderer use WebGPU correctly?                                                       | `.test.webgpu.ts`      | Verify pixels, picking, buffer writes, and resource cleanup.            |
| How does a page score in a [Lighthouse audit](/docs/internal/guidelines/testing-lighthouse/)? | `.test.lighthouse.ts`  | Check page load performance and best practices.                         |
| Can an interaction meet a latency or frame budget under sustained load?                       | `.test.performance.ts` | Measure scroll responsiveness while the grid receives continuous edits. |

### Sustained performance tests

Core, Viewport, and Scene provide the local `test:performance` command. From Core, run `mise exec -- pnpm run test:performance -- src/grid/grid.test.performance.ts` to measure sustained scrolling. Omit the file path to run the package suite.

Place `<feature>.test.performance.ts` beside the feature under `src/`. For example, use `src/grid/grid.test.performance.ts` for sustained grid scrolling. Keep reusable browser fixtures in the package's `test/fixtures/` directory as TypeScript modules.

The `vitest.performance.ts` configuration uses `libraryPerformanceTestConfig` to discover only `src/**/*.test.performance.ts`. The package command supports the full suite and a single file through the usual Vitest file filter. Each timing run collects fresh samples. Follow the [shared runner example](https://github.com/NVIDIA/elements/blob/main/projects/internals/vite/README.md#sustained-performance) for new workloads.

- **Test authors** define the workload, input size, update rate, warmup, duration, and rounds. Name the start and end of each measurement and its units. Verify the output and count missed updates so a test cannot pass by doing less work.
- **The shared runner** runs Vitest in Node.js and loads the production build in an isolated Chromium page. It owns setup, sampling, environment checks, reports, and cleanup on success or failure. A DOM workload can run without WebGPU.
- **The package** owns the correctness checks and budgets. Keep timing separate from tracing and resource observation. For example, a timestamp at GPU queue submission measures CPU submission latency. GPU completion and display presentation require separate evidence.

Run native timing locally on an idle machine. Keep deterministic checks and unit tests for the tools in hosted CI. Compare builds with the same workload and environment. Report inconclusive measurements when the controls cannot distinguish a known slowdown from noise.

### Render regression tests (`.test.render.ts`)

Core measures Chromium layout and style recalculation counts during interactions on an isolated Playwright page.
These counts include legitimate rendering and do not count forced reflows. Use `vitest.render.ts` with
`libraryRenderTestConfig`. Keep explicit count budgets, readiness, and completion boundaries in each scenario.
The [shared runner documentation](https://github.com/NVIDIA/elements/blob/main/projects/internals/vite/README.md#render)
includes the API, a complete grid example, calibration results, commands, and trace investigation guidance.

## Test Configuration

### Vitest Configs

Each test type has its own Vitest configuration:

- **Unit tests**: `vitest.config.ts` using `libraryTestConfig`
- **Browser benchmarks**: `vitest.bench.ts` using `libraryBenchConfig`
- **Axe tests**: `vitest.axe.ts` using `libraryAxeTestConfig`
- **Lighthouse tests**: `vitest.lighthouse.ts` using `libraryLighthouseTestConfig`
- **Sustained performance tests** use `vitest.performance.ts` with `libraryPerformanceTestConfig`.
- **Render tests**: `vitest.render.ts` using `libraryRenderTestConfig`
- **WebGPU tests**: `vitest.webgpu.ts` using `libraryWebGPUTestConfig`
- **Visual tests**: `vitest.visual.ts` using `libraryVisualTestConfig`
- **SSR tests**: `vitest.ssr.ts` using `libraryLitSSRTestConfig`

### HTML Templates

Lighthouse, Render, and Visual tests require HTML templates:

- `vitest.lighthouse.html` - Base template for Lighthouse tests
- `vitest.render.html` - Base template for Render tests
- `vitest.visual.html` - Base template for Visual tests

## Testing Utilities

### @internals/testing

Core testing utilities for DOM manipulation and element stability:

- `createFixture` - Creates test fixture DOM element
- `removeFixture` - Removes test fixture DOM
- `elementIsStable` - Waits for Lit element to be stable
- `emulateClick` - Triggers native click events
- `untilEvent` - Creates promise for event results
