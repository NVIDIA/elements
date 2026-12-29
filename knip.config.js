const PACKAGE_FILES = ['*.config.{js,ts,mjs,cjs}', '*.{js,ts,mjs,cjs}'];
const PROJECT_FILES = ['*.{js,ts,mjs,cjs}'];
const SOURCE_FILES = ['src/**/*.{js,ts,tsx}'];
const SOURCE_INDEX = ['src/**/index.{js,ts,tsx}'];
const BUILD_FILES = ['build/**/*.{js,ts}'];
const DEFINE_ENTRIES = ['src/**/define.ts'];
const SERVER_ENTRIES = ['src/**/server.ts'];
const EXAMPLE_ENTRIES = ['src/**/*.examples.ts'];
const TEST_ENTRIES = ['src/**/*.test.{ts,tsx}'];
const TEST_VARIANT_ENTRIES = ['src/**/*.test.*.ts'];
const TYPECHECK_ENTRIES = ['src/**/*.typecheck.ts'];
const BUNDLE_ENTRIES = ['src/bundle.ts'];
const VITE_CONFIGS = ['vite*.ts'];
const VITEST_CONFIGS = ['vitest*.ts'];

/** @type {(production: boolean) => import('knip').KnipConfig} */
const createConfig = production => ({
  exclude: ['catalog'],
  ignoreBinaries: ['mise', 'vale'],
  ignoreDependencies: [
    '@eslint/js',
    '@internals/patterns',
    '@internals/testing',
    '@lit-labs/ssr-client',
    '@modelcontextprotocol/ext-apps',
    '@nvidia-elements/code',
    '@nvidia-elements/forms',
    '@nvidia-elements/lint',
    '@nvidia-elements/markdown',
    '@nvidia-elements/media',
    '@nvidia-elements/styles',
    '@semantic-release/commit-analyzer',
    '@semantic-release/github',
    '@semantic-release/npm',
    '@typescript/lib-dom',
    'adm-zip',
    'archiver',
    'axe-core',
    'glob',
    'lit',
    'lit-html',
    'lint-staged',
    'markdown-it',
    'minisearch',
    'monaco-editor',
    'publint',
    'stylelint',
    'stylelint-config-standard',
    'ts-morph',
    'vite-plugin-virtual-html'
  ],
  ignoreFiles: ['projects/internals/vite/src/index.d.ts'],
  ignoreWorkspaces: ['projects/starters', 'projects/starters/**'],
  ignoreUnresolved: [
    '^\\.\\./test/demo\\.js$' // grid.examples.ts
  ],
  treatConfigHintsAsErrors: true,
  // Keep this map explicit so package additions and entrypoint changes are reviewed.
  workspaces: {
    '.': {
      entry: [
        'stylelint.config.mjs',
        '.husky/*',
        'projects/internals/ci/**/*.js',
        '.agents/skills/summarize-video-releases/scripts/render-video.js'
      ],
      project: ['*.{js,mjs}', '.husky/*', 'projects/internals/ci/**/*.js']
    },
    'projects/cli': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...TEST_ENTRIES, ...VITE_CONFIGS, ...VITEST_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES],
      // Windows provides this command for locating executables on PATH.
      ignoreBinaries: ['where.exe'],
      // The CLI bundle keeps these transitive imports external, so they remain runtime dependencies
      // even though the CLI source imports them through @internals/tools.
      ignoreDependencies: ['fast-glob', 'ignore']
    },
    'projects/code': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/core': {
      entry: [
        ...PACKAGE_FILES,
        ...BUILD_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...SERVER_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...BUILD_FILES, ...SOURCE_FILES],
      // Consumers provide Vue when opting in to the generated framework typings.
      ignoreDependencies: ['vue']
    },
    'projects/create': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...VITE_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/forms': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/internals/design': {
      entry: production ? ['scripts/write-design-md.js'] : [],
      project: ['src/**/*.js', 'scripts/**/*.js']
    },
    'projects/internals/eslint': {
      entry: [...SOURCE_INDEX],
      project: [...SOURCE_FILES]
    },
    'projects/internals/metadata': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...TEST_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS,
        ...(production ? ['src/tasks/!(*.utils).ts'] : [])
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/internals/patterns': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...EXAMPLE_ENTRIES, ...VITE_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/internals/testing': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...VITE_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/internals/tools': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...TEST_ENTRIES, ...VITE_CONFIGS, ...VITEST_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/internals/vite': {
      // Knip discovers the root bench:compare script only in the normal pass.
      entry: [...SOURCE_INDEX, ...(production ? ['src/bench/compare.js'] : [])],
      project: [...SOURCE_FILES]
    },
    'projects/lint': {
      entry: [...PACKAGE_FILES, ...SOURCE_INDEX, ...TEST_ENTRIES, ...VITE_CONFIGS, ...VITEST_CONFIGS],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/markdown': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/media': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/monaco': {
      entry: [
        ...PACKAGE_FILES,
        ...BUILD_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...BUILD_FILES, ...SOURCE_FILES]
    },
    'projects/pages': {
      entry: [...PROJECT_FILES],
      project: [...PROJECT_FILES]
    },
    'projects/pi': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...TEST_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS,
        ...(production ? ['src/scripts/write-resources.ts'] : [])
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES],
      ignoreDependencies: [
        '@nvidia-elements/themes', // Required by the externalized @nvidia-elements/lint runtime.
        '@pnpm/catalogs.config',
        '@pnpm/exportable-manifest',
        '@pnpm/read-project-manifest',
        '@pnpm/workspace.read-manifest',
        'fast-glob',
        'fflate',
        'ignore',
        'zod'
      ]
    },
    'projects/plot': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/scene': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...TYPECHECK_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES, ...(!production ? ['test/*.ts'] : [])]
    },
    'projects/foundations': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES],
      // Consumers provide Vue when opting in to the generated framework typings.
      ignoreDependencies: ['vue']
    },
    'projects/viewport': {
      entry: [
        ...PACKAGE_FILES,
        ...SOURCE_INDEX,
        ...DEFINE_ENTRIES,
        ...EXAMPLE_ENTRIES,
        ...TEST_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...BUNDLE_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...SOURCE_FILES]
    },
    'projects/site': {
      entry: [...PACKAGE_FILES, 'src/**/*.{js,ts}', ...VITEST_CONFIGS],
      project: [...PACKAGE_FILES, 'src/**/*.{js,ts}', ...VITEST_CONFIGS],
      ignoreDependencies: ['@nvidia-elements/plot', '@nvidia-elements/scene', '@nvidia-elements/viewport']
    },
    'projects/styles': {
      entry: [
        ...PACKAGE_FILES,
        ...BUILD_FILES,
        ...SOURCE_INDEX,
        ...EXAMPLE_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...BUILD_FILES, ...SOURCE_FILES]
    },
    'projects/themes': {
      entry: [
        ...PACKAGE_FILES,
        ...BUILD_FILES,
        ...SOURCE_INDEX,
        ...EXAMPLE_ENTRIES,
        ...TEST_VARIANT_ENTRIES,
        ...VITE_CONFIGS,
        ...VITEST_CONFIGS
      ],
      project: [...PROJECT_FILES, ...BUILD_FILES, ...SOURCE_FILES]
    }
  }
});

/**
 * Tests remain roots in the normal pass. Production analysis keeps documentation and
 * examples. Private package barrels also have their exports checked for real usage.
 * @param {{ production?: boolean }} options
 * @returns {import('knip').KnipConfig}
 */
export default function ({ production = false }) {
  const config = createConfig(production);
  if (!production) return config;

  const testFiles = ['**/*.test.{js,ts,tsx}', '**/*.test.*.{js,ts,tsx}', 'vitest*.ts'];
  return {
    ...config,
    ignoreExportsUsedInFile: true,
    workspaces: Object.fromEntries(
      Object.entries(config.workspaces).map(([name, workspace]) => [
        name,
        {
          ...workspace,
          includeEntryExports: ['projects/core', 'projects/forms', 'projects/foundations'].includes(name),
          // Knip treats Vite library entries as dev-only, so discover Code's languages via package exports.
          ...(name === 'projects/code' ? { vite: { config: [] } } : {}),
          // Examples and Vite configurations export framework entry points.
          ignoreIssues: { 'src/**/*.examples.ts': ['exports', 'types'], 'vite*.ts': ['exports'] },
          entry: [
            ...workspace.entry
              // Knip discovers package exports and binaries through tsconfig.lib.json.
              .filter(
                pattern => pattern !== SOURCE_INDEX[0] && !pattern.includes('.test.') && !pattern.startsWith('vitest')
              )
              .map(pattern => `${pattern}!`),
            ...testFiles.map(pattern => `!${pattern}!`)
          ],
          project: [...workspace.project.map(pattern => `${pattern}!`), ...testFiles.map(pattern => `!${pattern}!`)]
        }
      ])
    )
  };
}
