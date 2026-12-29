import { existsSync } from 'node:fs';
import importPlugin from 'eslint-plugin-import';
import jsdoc from 'eslint-plugin-jsdoc';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import deadCode from '../local/dead-code.js';
import exampleApprovedDomains from '../local/example-approved-domains.js';
import exampleCssQuality from '../local/example-css-quality.js';
import exampleMetadata from '../local/example-metadata.js';
import exampleNaming from '../local/example-naming.js';
import exampleTemplateSize from '../local/example-template-size.js';
import maxJsdocLength from '../local/max-jsdoc-length.js';
import noDeepClassInheritance from '../local/no-deep-class-inheritance.js';
import noInternalExternalImports from '../local/no-internal-external-imports.js';
import noItEach from '../local/no-it-each.js';
import noJsdocImplementationValues from '../local/no-jsdoc-implementation-values.js';
import noNamespaceImports from '../local/no-namespace-imports.js';
import noStyleElementCreation from '../local/no-style-element-creation.js';
import requireElementStable from '../local/require-element-stable.js';
import requireFixtureCleanup from '../local/require-fixture-cleanup.js';
import requireListenerCleanup from '../local/require-listener-cleanup.js';
import requireObserverCleanup from '../local/require-observer-cleanup.js';
import requireSpdxHeader from '../local/require-spdx-header.js';
import requireTimerCleanup from '../local/require-timer-cleanup.js';
import requireUnitTest from '../local/require-unit-test.js';
import { layoutPerformanceConfig } from './performance.js';

const source = ['src/**/*.ts', 'src/**/*.tsx', 'src/**/*.d.ts'];
const tests = [
  'src/test/*.ts',
  'test/fixtures/**/*.ts',
  '**/*.test.ts',
  '**/*.test.bench.ts',
  '**/*.test.webgpu.ts',
  '**/*.test.performance.ts',
  '**/*.test.render.ts',
  '**/*.test.visual.ts',
  '**/*.test.lighthouse.ts',
  '**/*.test.axe.ts',
  '**/*.test.ssr.ts'
];
const examples = ['**/*.examples.ts'];
const ignores = [
  'node_modules/',
  'coverage/',
  'dist/',
  'build/',
  'src/vendor/',
  '.visual/',
  '.lighthouse/',
  '.render/',
  '.wireit/',
  '.11ty-vite/'
];
const project = existsSync('./tsconfig.eslint.json') ? './tsconfig.eslint.json' : './tsconfig.json';

/** @type {import('eslint').Linter.Config[]} */
const config = {
  files: [...source, ...tests, ...examples],
  ignores,
  plugins: {
    '@typescript-eslint': tseslint.plugin,
    import: importPlugin,
    jsdoc,
    'local-typescript': {
      rules: {
        'max-jsdoc-length': maxJsdocLength,
        'no-dead-code': deadCode,
        'no-deep-class-inheritance': noDeepClassInheritance,
        'no-internal-external-imports': noInternalExternalImports,
        'no-namespace-imports': noNamespaceImports,
        'no-style-element-creation': noStyleElementCreation,
        'no-it-each': noItEach,
        'no-jsdoc-implementation-values': noJsdocImplementationValues,
        'example-metadata': exampleMetadata,
        'example-naming': exampleNaming,
        'example-template-size': exampleTemplateSize,
        'example-css-quality': exampleCssQuality,
        'example-approved-domains': exampleApprovedDomains,
        'require-fixture-cleanup': requireFixtureCleanup,
        'require-element-stable': requireElementStable,
        'require-listener-cleanup': requireListenerCleanup,
        'require-observer-cleanup': requireObserverCleanup,
        'require-timer-cleanup': requireTimerCleanup,
        'require-spdx-header': requireSpdxHeader,
        'require-unit-test': requireUnitTest
      }
    }
  },
  rules: {
    ...Object.assign({}, ...tseslint.configs.strictTypeChecked.map(c => c.rules)),
    complexity: ['error', { max: 10 }], // https://en.wikipedia.org/wiki/Cyclomatic_complexity
    eqeqeq: 'error',
    'local-typescript/no-namespace-imports': 'error',
    'no-restricted-syntax': [
      'error',
      {
        selector:
          ':matches(PropertyDefinition, MethodDefinition)[accessibility="private"]:not(:has(Decorator)):not([kind="constructor"])',
        message: 'Use #private instead'
      }
    ],
    'prefer-const': 'error',
    'no-useless-catch': 'error',
    'no-unreachable': 'error',
    'no-useless-return': 'error',
    'no-param-reassign': 'error',
    'no-warning-comments': 'error',
    'max-nested-callbacks': ['error', 3],
    'no-shadow': ['error', { allow: ['_', 'args', 'resolve', 'cwd'] }], // globals and a few large refactors
    'no-restricted-imports': ['error', { patterns: ['**/dist/**', '**/node_modules/**'] }],
    'max-depth': ['error', 3],
    'max-params': ['error', 3],
    'max-lines': ['error', 1000],
    'max-statements': ['error', 15],
    'max-lines-per-function': ['error', 50],
    'max-statements-per-line': ['error', { max: 1 }],
    'import/extensions': ['error', 'ignorePackages', { js: 'always', 'css?inline': 'never' }],
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/only-throw-error': 'error',
    '@typescript-eslint/no-floating-promises': 'error',
    '@typescript-eslint/consistent-type-imports': 'error',
    '@typescript-eslint/no-confusing-void-expression': 'off',
    '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
    '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_|Demo|Test|T', argsIgnorePattern: '^_' }],
    '@typescript-eslint/explicit-member-accessibility': ['error', { accessibility: 'no-public' }],
    '@typescript-eslint/switch-exhaustiveness-check': ['error', { requireDefaultForNonUnion: false }],
    '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'error',
    // prevent usage of overlapping/conflicting type annotations between jsdoc and TypeScript metadata
    'jsdoc/no-types': 'error',
    'jsdoc/valid-types': 'error',
    'jsdoc/check-tag-names': 'error',
    'jsdoc/informative-docs': 'error',
    'local-typescript/no-dead-code': ['warn'],
    // Warn while existing long member descriptions migrate to concise API contracts.
    'local-typescript/max-jsdoc-length': ['warn', { maxLength: 400 }],
    'local-typescript/no-dead-code': ['warn'], // todo, this should be migrated to the internal playground template config
    'local-typescript/no-deep-class-inheritance': [
      'error',
      { maxDepth: 2, allowedRoots: ['HTMLElement', 'LitElement', 'FormControlMixin', 'ButtonFormControlMixin'] }
    ],
    'local-typescript/require-listener-cleanup': 'error',
    'local-typescript/require-observer-cleanup': 'error',
    'local-typescript/require-timer-cleanup': 'error',
    'local-typescript/no-internal-external-imports': 'error',
    'local-typescript/require-unit-test': 'error',
    '@typescript-eslint/no-unnecessary-type-assertion': 'error',
    '@typescript-eslint/no-misused-promises': 'error',
    '@typescript-eslint/unbound-method': 'error',
    '@typescript-eslint/await-thenable': 'error',
    '@typescript-eslint/no-unsafe-member-access': 'error',
    '@typescript-eslint/no-unsafe-assignment': 'error',
    '@typescript-eslint/no-unsafe-return': 'error',
    '@typescript-eslint/no-unsafe-call': 'error',
    '@typescript-eslint/no-unsafe-argument': 'error',
    '@typescript-eslint/no-unsafe-enum-comparison': 'error',
    '@typescript-eslint/prefer-promise-reject-errors': 'error',
    '@typescript-eslint/restrict-template-expressions': 'off',
    '@typescript-eslint/no-redundant-type-constituents': 'error',
    '@typescript-eslint/no-unnecessary-condition': 'error',
    '@typescript-eslint/no-useless-default-assignment': 'error',
    '@typescript-eslint/no-non-null-assertion': 'error',
    '@typescript-eslint/no-unnecessary-template-expression': 'error',
    '@typescript-eslint/no-deprecated': 'error',
    '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
    '@typescript-eslint/no-unnecessary-type-conversion': 'error',
    '@typescript-eslint/prefer-reduce-type-parameter': 'error',
    '@typescript-eslint/prefer-readonly': 'error',
    'id-length': ['error', { min: 2, exceptions: ['_'] }],
    // todo: enable these rules incrementally as the codebase is cleaned up
    '@typescript-eslint/require-await': 'off',
    '@typescript-eslint/no-extraneous-class': 'off',
    '@typescript-eslint/no-unnecessary-type-parameters': 'off',
    '@typescript-eslint/explicit-function-return-type': 'off'
  },
  settings: {
    jsdoc: {
      structuredTags: {
        internal: { name: true },
        element: { name: true },
        event: { name: 'text' },
        slot: { name: true },
        cssprop: { name: true },
        csspart: { name: true },
        attr: { name: true },
        attribute: { name: true },
        reflect: { name: false },
        command: { name: true },
        entrypoint: { name: true },
        documentation: { name: true },
        tags: { name: true },
        aria: { name: true },
        experimental: { name: true },
        hotPath: { name: false },
        alpha: { name: true },
        beta: { name: true },
        stable: { name: true },
        themes: { name: true },
        responsive: { name: true }
      }
    }
  }
};

const implementationDocumentationConfig = {
  files: source,
  ignores: [...ignores, ...tests, ...examples],
  rules: {
    'local-typescript/no-jsdoc-implementation-values': 'error'
  }
};

/** @type {import('eslint').Linter.Config[]} */
export const browserTypescriptConfig = [
  {
    ignores // https://github.com/eslint/eslint/discussions/18304
  },
  {
    ...config,
    rules: {
      ...config.rules,
      'local-typescript/no-style-element-creation': 'error'
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project,
        ecmaVersion: 'latest',
        sourceType: 'module'
      },
      globals: {
        ...globals.browser
      }
    }
  },
  implementationDocumentationConfig,
  {
    files: [...tests],
    rules: {
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-deprecated': 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'max-statements': 'off',
      'max-nested-callbacks': 'off',
      'local-typescript/no-it-each': 'error',
      'local-typescript/require-fixture-cleanup': ['error'],
      'local-typescript/require-element-stable': ['off'], // temporarily disabled, will enable in followup
      'local-typescript/require-listener-cleanup': ['off'],
      'local-typescript/require-observer-cleanup': ['off'],
      'local-typescript/require-timer-cleanup': ['off']
    }
  },
  {
    files: ['**/*.examples.ts'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'jsdoc/informative-docs': 'off',
      'local-typescript/example-metadata': ['error'],
      'local-typescript/example-naming': ['error'],
      'local-typescript/example-template-size': ['error'],
      'local-typescript/example-css-quality': ['error'],
      'local-typescript/example-approved-domains': ['error']
    }
  },
  ...layoutPerformanceConfig
];

/** @type {import('eslint').Linter.Config[]} */
export const nodeTypescriptConfig = [
  {
    ignores // https://github.com/eslint/eslint/discussions/18304
  },
  {
    ...config,
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project,
        ecmaVersion: 'latest',
        sourceType: 'module'
      },
      globals: {
        ...globals.node
      }
    }
  },
  implementationDocumentationConfig,
  {
    files: [...tests],
    rules: {
      '@typescript-eslint/no-unused-expressions': 'off',
      'max-lines': 'off',
      'max-statements': 'off',
      'max-lines-per-function': 'off',
      'max-nested-callbacks': 'off',
      'local-typescript/no-it-each': 'error',
      'local-typescript/require-fixture-cleanup': ['error'],
      'local-typescript/require-element-stable': ['off'], // temporarily disabled, will enable in followup
      'local-typescript/require-listener-cleanup': ['off'],
      'local-typescript/require-observer-cleanup': ['off'],
      'local-typescript/require-timer-cleanup': ['off']
    }
  },
  {
    files: ['**/*.examples.ts'],
    rules: {
      'max-lines': 'off',
      'jsdoc/informative-docs': 'off',
      'local-typescript/example-metadata': ['error'],
      'local-typescript/example-naming': ['error'],
      'local-typescript/example-template-size': ['error'],
      'local-typescript/example-css-quality': ['error'],
      'local-typescript/example-approved-domains': ['error']
    }
  }
];
