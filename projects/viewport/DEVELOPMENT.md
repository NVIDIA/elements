# Development

| Command                     | Description                                        |
| --------------------------- | -------------------------------------------------- |
| `pnpm run build`            | Build the library                                  |
| `pnpm run build:watch`      | Build the library with file watching               |
| `pnpm run dev`              | Start development mode with file watching          |
| `pnpm run lint`             | Lint source files                                  |
| `pnpm run lint:fix`         | Fix source lint issues                             |
| `pnpm run test`             | Run unit tests                                     |
| `pnpm run test:watch`       | Run unit tests in watch mode                       |
| `pnpm run test:bench`       | Run browser performance benchmarks                 |
| `pnpm run test:performance` | Measure sustained interactions in Chromium locally |
| `pnpm run test:axe`         | Run accessibility tests                            |
| `pnpm run test:coverage`    | Run unit tests with coverage                       |
| `pnpm run test:types`       | Type-check source, tests, and examples             |
| `pnpm run test:visual`      | Run visual regression tests                        |
| `pnpm run test:ssr`         | Run server-side rendering tests                    |
| `pnpm run test:lighthouse`  | Run Lighthouse performance tests                   |
| `pnpm run ci`               | Run the project CI pipeline                        |

Run `mise exec -- pnpm run test:performance -- src/detailset/detailset.test.performance.ts` to select a single workload. See the [shared runner](../internals/vite/README.md#sustained-performance) for report paths and measurement boundaries.
