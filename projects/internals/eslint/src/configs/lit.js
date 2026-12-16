import html from '@html-eslint/eslint-plugin';
import lit from 'eslint-plugin-lit';
import litA11y from 'eslint-plugin-lit-a11y';
import wc from 'eslint-plugin-wc';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import elementDescriptionLength from '../local/element-description-length.js';
import noDuplicateBaseStyles from '../local/no-duplicate-base-styles.js';
import noHostManagedAriaAttributes from '../local/no-host-managed-aria-attributes.js';
import noInvalidCssParts from '../local/no-invalid-css-parts.js';
import noMissingBundleRegistration from '../local/no-missing-bundle-registration.js';
import noMissingBundleTest from '../local/no-missing-bundle-test.js';
import noSingleConsumerInternalBase from '../local/no-single-consumer-internal-base.js';
import primitiveProperty from '../local/primitive-property.js';
import requireComponentMetadata from '../local/require-component-metadata.js';
import requireComposedEvents from '../local/require-composed-events.js';
import requireElementDefinitions from '../local/require-element-definitions.js';
import requireHostCssprop from '../local/require-host-cssprop.js';
import requireInternalHost from '../local/require-internal-host.js';
import requireSlotJsdoc from '../local/require-slot-jsdoc.js';
import requireTestCompleteness from '../local/require-test-completeness.js';
import requiredCssParts from '../local/required-css-parts.js';
import reservedEventNames from '../local/reserved-event-names.js';
import reservedPropertyNames from '../local/reserved-property-names.js';
import statelessProperty from '../local/stateless-property.js';

const source = ['src/**/*.ts', 'src/**/*.tsx', 'src/**/*.d.ts'];
const tests = [
  'src/test/*.ts',
  '**/*.test.ts',
  '**/*.test.bench.ts',
  '**/*.test.webgpu.ts',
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
  '.wireit/'
];

/** @type {import('eslint').Linter.Config[]} */
export const litConfig = [
  {
    ignores // https://github.com/eslint/eslint/discussions/18304
  },
  {
    files: [...source, ...tests, ...examples],
    ignores,
    plugins: {
      wc: wc,
      'lit-a11y': litA11y,
      lit,
      html,
      local: {
        rules: {
          'reserved-property-names': reservedPropertyNames,
          'primitive-property': primitiveProperty,
          'reserved-event-names': reservedEventNames,
          'stateless-property': statelessProperty,
          'required-css-parts': requiredCssParts,
          'no-invalid-css-parts': noInvalidCssParts,
          'require-component-metadata': requireComponentMetadata,
          'require-host-cssprop': requireHostCssprop,
          'no-duplicate-base-styles': noDuplicateBaseStyles,
          'require-slot-jsdoc': requireSlotJsdoc,
          'element-description-length': elementDescriptionLength,
          'require-internal-host': requireInternalHost,
          'require-element-definitions': requireElementDefinitions,
          'require-test-completeness': requireTestCompleteness,
          'require-composed-events': requireComposedEvents,
          'no-missing-bundle-registration': noMissingBundleRegistration,
          'no-missing-bundle-test': noMissingBundleTest,
          'no-host-managed-aria-attributes': noHostManagedAriaAttributes,
          'no-single-consumer-internal-base': noSingleConsumerInternalBase
        }
      }
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
        ecmaVersion: 'latest',
        sourceType: 'module'
      },
      globals: {
        ...globals.browser
      }
    },
    rules: {
      ...litA11y.configs.recommended.rules,
      'wc/no-constructor-attributes': ['error'],
      'wc/no-invalid-element-name': ['error'],
      'wc/no-self-class': ['error'],
      'wc/attach-shadow-constructor': ['error'],
      'wc/no-closed-shadow-root': ['error'],
      'wc/no-constructor-params': ['error'],
      'wc/no-typos': ['error'],
      'lit/attribute-value-entities': ['error'],
      'lit/binding-positions': ['error'],
      'lit/no-duplicate-template-bindings': ['error'],
      'lit/no-invalid-escape-sequences': ['error'],
      'lit/no-invalid-html': ['error'],
      'lit/no-legacy-imports': ['error'],
      'lit/no-legacy-template-syntax': ['error'],
      'lit/no-private-properties': ['error'],
      'lit/no-property-change-update': ['error'],
      'lit/no-template-arrow': ['off'], // TODO
      'lit/no-template-bind': ['error'],
      'lit/no-this-assign-in-render': ['off'], // TODO
      'lit/no-useless-template-literals': ['error'],
      'lit/no-value-attribute': ['error'],
      'lit/prefer-nothing': ['error'],
      'lit/quoted-expressions': ['error'],
      'lit/value-after-constraints': ['error'],
      'lit/no-complex-attribute-binding': ['off'], // rule is not working when type is being resolved from a generic type parameter
      'lit-a11y/anchor-has-content': ['off'], // rule does not check for aria-label
      'lit-a11y/click-events-have-key-events': ['off'], // a11y may be handled by @keyNavigationList controller
      ...html.configs.recommended.rules,
      'html/no-extra-spacing-text': ['off'], // todo: run lint:fix
      'html/indent': ['off', 2], // todo: run lint:fix
      'html/use-baseline': ['off'], // disabled we use chrome specific APIs with fallbacks
      'html/attrs-newline': ['off'], // disabled interferes with example templates
      'html/element-newline': ['off'], // disabled interferes with example templates
      'html/require-closing-tags': ['off'], // disabled interferes with example templates
      'html/no-extra-spacing-attrs': ['off'], // disabled interferes with example templates
      'html/no-extra-spacing-tags': ['off'] // prettier
    }
  },
  // library implementation files
  {
    files: [...source],
    ignores: [...ignores, ...tests, ...examples],
    rules: {
      'local/reserved-property-names': ['error'],
      'local/primitive-property': ['error'],
      'local/reserved-event-names': ['error'],
      'local/stateless-property': ['error'],
      'local/required-css-parts': ['error'],
      'local/no-invalid-css-parts': ['error'],
      'local/require-component-metadata': ['error'],
      'local/element-description-length': ['error'],
      'local/require-host-cssprop': ['error'],
      'local/no-duplicate-base-styles': ['error'],
      'local/require-slot-jsdoc': ['error'],
      'local/require-internal-host': ['error'],
      'local/require-element-definitions': ['error'],
      'local/require-composed-events': ['error'],
      'local/no-host-managed-aria-attributes': ['error'],
      'local/no-single-consumer-internal-base': ['error'],
      'local/require-test-completeness': [
        'error',
        {
          exclude: [
            'panel',
            'dropdown-group',
            'progressive-filter-chip',
            'format-datetime',
            'format-number',
            'format-relative-time'
          ]
        }
      ]
    }
  }
];
