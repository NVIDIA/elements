// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser as css } from '@lezer/css';
import { parser as source } from '@lezer/javascript';

import { parser as html } from './html-parser.js';
import { createTemplateNesting } from './template-nesting.js';

export const parser: typeof source = source.configure({
  wrap: createTemplateNesting(language => (language === 'html' ? html : css))
});
