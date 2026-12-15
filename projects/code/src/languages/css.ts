// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { registerLanguageResources } from '../internal/languages/registry.js';

registerLanguageResources({
  id: 'css',
  loadParser: () => import('@lezer/css').then(module => module.parser)
});
