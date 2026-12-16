// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/icons/chevron.js';
import '@nvidia-elements/core/icon/define.js';
import { Breadcrumb } from '@nvidia-elements/core/breadcrumb';
import { define } from '@nvidia-elements/foundations/internal/define';

define(Breadcrumb);

declare global {
  interface HTMLElementTagNameMap {
    'nve-breadcrumb': Breadcrumb;
  }
}
