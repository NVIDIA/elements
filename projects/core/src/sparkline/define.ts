// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Sparkline } from '@nvidia-elements/core/sparkline';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Sparkline);

declare global {
  interface HTMLElementTagNameMap {
    'nve-sparkline': Sparkline;
  }
}
