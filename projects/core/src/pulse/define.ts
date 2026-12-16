// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/define.js';
import { Pulse } from '@nvidia-elements/core/pulse';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Pulse);

declare global {
  interface HTMLElementTagNameMap {
    'nve-pulse': Pulse;
  }
}
