// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Gauge } from '@nvidia-elements/core/gauge';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Gauge);

declare global {
  interface HTMLElementTagNameMap {
    'nve-gauge': Gauge;
  }
}
