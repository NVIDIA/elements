// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { CSSLanguage } from '@eslint/css';
import type { Linter } from 'eslint';

import noCustomBackgroundGradients from '../rules/no-custom-background-gradients.js';
import noDeprecatedCssImports from '../rules/no-deprecated-css-imports.js';
import noDeprecatedCssVariable from '../rules/no-deprecated-css-variable.js';
import noDisplayOverride from '../rules/no-display-override.js';
import noUnexpectedCssValue from '../rules/no-unexpected-css-value.js';
import noUnexpectedCssVariable from '../rules/no-unexpected-css-variable.js';
import noUnknownCssVariable from '../rules/no-unknown-css-variable.js';
import { elementsIgnorePatterns } from './ignores.js';

const source = ['src/**/*.css'];
const ignores = [...elementsIgnorePatterns, 'src/**/*.snippets.html'];

export const elementsCssConfig: Linter.Config = {
  files: [...source],
  ignores,
  language: 'css/css',
  languageOptions: {
    tolerant: true
  },
  plugins: {
    css: {
      languages: {
        css: new CSSLanguage()
      }
    },
    '@nvidia-elements/lint': {
      rules: {
        'no-unexpected-css-variable': noUnexpectedCssVariable,
        'no-unexpected-css-value': noUnexpectedCssValue,
        'no-unknown-css-variable': noUnknownCssVariable,
        'no-deprecated-css-variable': noDeprecatedCssVariable,
        'no-deprecated-css-imports': noDeprecatedCssImports,
        'no-custom-background-gradients': noCustomBackgroundGradients,
        'no-display-override': noDisplayOverride
      }
    }
  },
  rules: {
    '@nvidia-elements/lint/no-unexpected-css-variable': ['error'],
    '@nvidia-elements/lint/no-unexpected-css-value': ['error'],
    '@nvidia-elements/lint/no-unknown-css-variable': ['error'],
    '@nvidia-elements/lint/no-deprecated-css-variable': ['error'],
    '@nvidia-elements/lint/no-deprecated-css-imports': ['error'],
    '@nvidia-elements/lint/no-display-override': ['error'],
    '@nvidia-elements/lint/no-custom-background-gradients': ['error']
  }
};
