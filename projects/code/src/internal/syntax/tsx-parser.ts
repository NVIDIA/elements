// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { parser as javascript } from './javascript-parser.js';

export const parser: typeof javascript = javascript.configure({ dialect: 'ts jsx' });
