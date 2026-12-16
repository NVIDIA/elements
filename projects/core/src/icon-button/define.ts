// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/icon/define.js';
import { IconButton } from '@nvidia-elements/core/icon-button';
import { define } from '@nvidia-elements/foundations/internal/define';

define(IconButton);

declare global {
  interface HTMLElementTagNameMap {
    'nve-icon-button': IconButton;
  }
}
