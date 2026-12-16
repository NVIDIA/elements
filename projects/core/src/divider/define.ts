// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Divider } from '@nvidia-elements/core/divider';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Divider);

declare global {
  interface HTMLElementTagNameMap {
    'nve-divider': Divider;
  }
}
