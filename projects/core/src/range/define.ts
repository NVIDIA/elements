// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/forms/define.js';
import { Range } from '@nvidia-elements/core/range';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Range);

declare global {
  interface HTMLElementTagNameMap {
    'nve-range': Range;
  }
}
