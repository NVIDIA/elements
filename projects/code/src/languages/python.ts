// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { registerLanguageResources } from '../internal/languages/registry.js';

registerLanguageResources({
  id: 'python',
  loadParser: () => import('@lezer/python').then(module => module.parser)
});
