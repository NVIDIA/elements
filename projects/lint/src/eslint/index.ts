// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Linter } from 'eslint';

import { elementsCssConfig } from './configs/css.js';
import { elementsHtmlConfig } from './configs/html.js';
import { elementsGlobalIgnoresConfig } from './configs/ignores.js';
import { elementsJsonConfig } from './configs/json.js';

export const VERSION = '0.0.0';

export const elementsRecommended: Linter.Config[] = [
  elementsGlobalIgnoresConfig, // https://github.com/eslint/eslint/discussions/18304
  elementsHtmlConfig,
  elementsCssConfig,
  elementsJsonConfig
];

export { elementsHtmlConfig, elementsCssConfig, elementsJsonConfig };
