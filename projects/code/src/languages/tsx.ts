// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { registerLanguageResources } from '../internal/languages/registry.js';

registerLanguageResources({
  id: 'tsx',
  loadParser: () => import('../internal/syntax/tsx-parser.js').then(module => module.parser)
});
