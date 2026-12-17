# Development

| Command                    | Description                               |
| -------------------------- | ----------------------------------------- |
| `pnpm run build`           | Build the library                         |
| `pnpm run build:watch`     | Build the library with file watching      |
| `pnpm run dev`             | Start development mode with file watching |
| `pnpm run lint`            | Lint source files                         |
| `pnpm run lint:fix`        | Fix source lint errors                    |
| `pnpm run test`            | Run unit tests                            |
| `pnpm run test:types:unit` | Type-check scoped unit tests              |
| `pnpm run test:watch`      | Run unit tests in watch mode              |
| `pnpm run test:axe`        | Run accessibility tests                   |
| `pnpm run test:coverage`   | Run unit tests with coverage              |
| `pnpm run test:visual`     | Run visual regression tests               |
| `pnpm run test:ssr`        | Run server-side rendering tests           |
| `pnpm run test:lighthouse` | Run Lighthouse performance tests          |
| `pnpm run ci`              | Run the project CI pipeline               |

`mise exec -- pnpm run test:types:unit` checks the localization controller and service unit tests in `src/internal/i18n`.
To add a test family, update the included tests in `tsconfig.test.json` and the inputs for the Wireit task in `package.json`.
