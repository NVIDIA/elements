// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Toolbar } from '@nvidia-elements/core/toolbar';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Toolbar);

declare global {
  interface HTMLElementTagNameMap {
    'nve-toolbar': Toolbar;
  }
}
