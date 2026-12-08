# Development

`internals` has no `package.json` of its own. Each subdirectory is a private workspace package (`@internals/<name>`), so run scripts from the subdirectory, such as `cd projects/internals/tools`. Every package defines `ci`. Other scripts vary:

| Package    | Scripts                                                                                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci`       | `coverage`, `test`                                                                                                                                                                                                            |
| `design`   | `build`, `sync:root`, `lint`, `lint:fix`, `test`, `test:spec`                                                                                                                                                                 |
| `eslint`   | `test`                                                                                                                                                                                                                        |
| `metadata` | `dev`, `build`, `generate:api`, `generate:tests`, `generate:examples`, `generate:adoption`, `generate:lighthouse`, `generate:wireit`, `generate:releases`, `generate:projects`, `test`, `test:watch`, `test:coverage`, `lint` |
| `patterns` | `dev`, `build`, `build:watch`, `lint`, `test:types`                                                                                                                                                                           |
| `testing`  | `build`, `lint`, `lint:fix`                                                                                                                                                                                                   |
| `tools`    | `build`, `test`, `test:watch`, `test:coverage`, `lint`                                                                                                                                                                        |
| `vite`     | `test`                                                                                                                                                                                                                        |

Run them as `pnpm run <script>`. See [BUILD.md](./BUILD.md) for build orchestration and [RELEASE.md](./RELEASE.md) for release setup.
