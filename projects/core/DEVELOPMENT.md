# Development

| Command                     | Description                                        |
| --------------------------- | -------------------------------------------------- |
| `pnpm run build`            | Build the library                                  |
| `pnpm run dev`              | Start development mode with file watching          |
| `pnpm run lint`             | Lint source files                                  |
| `pnpm run lint:fix`         | Auto-fix lint issues                               |
| `pnpm run test`             | Run unit tests                                     |
| `pnpm run test:types`       | Check generated JSX and Vue declarations           |
| `pnpm run test:types:unit`  | Type-check scoped unit tests                       |
| `pnpm run test:render`      | Run Chromium rendering regressions                 |
| `pnpm run test:bench`       | Run browser benchmarks                             |
| `pnpm run test:performance` | Measure sustained interactions in Chromium locally |
| `pnpm run test:watch`       | Run unit tests in watch mode                       |
| `pnpm run test:axe`         | Run accessibility tests                            |
| `pnpm run test:coverage`    | Run unit tests with coverage                       |
| `pnpm run test:lighthouse`  | Run Lighthouse performance tests                   |
| `pnpm run test:ssr`         | Run SSR compatibility tests                        |
| `pnpm run test:visual`      | Run visual regression tests                        |
| `pnpm run ci`               | Run the full CI pipeline                           |

`mise exec -- pnpm run test:types:unit` checks the radio and radio group unit tests in `src/radio`.
To add a test family, update the included tests in `tsconfig.test.json` and the inputs for the Wireit task in `package.json`.

Run `mise exec -- pnpm run test:performance -- src/grid/grid.test.performance.ts` to select a single workload. See the [shared runner](../internals/vite/README.md#sustained-performance) for report paths and measurement boundaries.
